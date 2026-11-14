import Foundation
import Capacitor
import AVFoundation
import CoreMotion
import UserNotifications
import UIKit

/**
 * AppBlocker — iOS implementation (starter).
 *
 * The Android version of this plugin does app-blocking, exact alarms,
 * usage stats, etc. iOS sandboxing means each feature maps differently:
 *
 *   Android feature          iOS equivalent
 *   ─────────────────────    ─────────────────────────────────────────────
 *   App blocking overlay  →  Screen Time API (FamilyControls +
 *                            ManagedSettings + DeviceActivity).
 *                            Requires the com.apple.developer.family-controls
 *                            entitlement — request it from Apple first.
 *   Exact lock-screen alarm→ UNUserNotificationCenter (time-sensitive /
 *                            critical alerts need an entitlement too).
 *   UsageStatsManager     →  DeviceActivityReport (opaque, report-only).
 *   Hardware step sensor  →  CMPedometer (implemented below).
 *   Native TTS            →  AVSpeechSynthesizer (implemented below).
 *
 * Methods not yet implemented natively resolve with the same safe defaults
 * as the JS stub, so the app never crashes while features are in progress.
 *
 * To activate: add both ios-starter files to the Xcode app target after
 * `npx cap add ios`, then remove the `ios:` key from src/plugins/AppBlocker.ts
 * and run `npm run ios:sync`.
 */
@objc(AppBlockerPlugin)
public class AppBlockerPlugin: CAPPlugin {

    private let synthesizer = AVSpeechSynthesizer()
    private let pedometer   = CMPedometer()

    // ── Text-to-speech ────────────────────────────────────────────────
    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        guard !text.isEmpty else { call.resolve(); return }
        let utterance = AVSpeechUtterance(string: text)
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate
        synthesizer.speak(utterance)
        call.resolve()
    }

    @objc func stopSpeak(_ call: CAPPluginCall) {
        synthesizer.stopSpeaking(at: .immediate)
        call.resolve()
    }

    // ── Device info ───────────────────────────────────────────────────
    @objc func getManufacturer(_ call: CAPPluginCall) {
        call.resolve(["manufacturer": "Apple", "model": UIDevice.current.model])
    }

    // ── Native wheel time picker ──────────────────────────────────────
    @objc func pickTime(_ call: CAPPluginCall) {
        let hour    = call.getInt("hour") ?? 6
        let minutes = call.getInt("minutes") ?? 0
        DispatchQueue.main.async {
            guard let bridgeVC = self.bridge?.viewController else {
                call.resolve(["cancelled": true]); return
            }
            let picker = UIDatePicker()
            picker.datePickerMode = .time
            picker.preferredDatePickerStyle = .wheels
            var comps = DateComponents(); comps.hour = hour; comps.minute = minutes
            if let d = Calendar.current.date(from: comps) { picker.date = d }

            let vc = UIViewController()
            vc.view.backgroundColor = .systemBackground
            picker.translatesAutoresizingMaskIntoConstraints = false
            vc.view.addSubview(picker)
            NSLayoutConstraint.activate([
                picker.centerXAnchor.constraint(equalTo: vc.view.centerXAnchor),
                picker.topAnchor.constraint(equalTo: vc.view.safeAreaLayoutGuide.topAnchor, constant: 16),
            ])
            let done = UIButton(type: .system)
            done.setTitle("Set Time", for: .normal)
            done.titleLabel?.font = .boldSystemFont(ofSize: 18)
            done.translatesAutoresizingMaskIntoConstraints = false
            vc.view.addSubview(done)
            NSLayoutConstraint.activate([
                done.centerXAnchor.constraint(equalTo: vc.view.centerXAnchor),
                done.topAnchor.constraint(equalTo: picker.bottomAnchor, constant: 12),
            ])
            done.addAction(UIAction { _ in
                let c = Calendar.current.dateComponents([.hour, .minute], from: picker.date)
                vc.dismiss(animated: true)
                call.resolve(["hour": c.hour ?? hour, "minutes": c.minute ?? minutes, "cancelled": false])
            }, for: .touchUpInside)

            if let sheet = vc.sheetPresentationController {
                sheet.detents = [.medium()]
                sheet.prefersGrabberVisible = true
            }
            // Swiping the sheet away counts as cancel.
            vc.presentationController?.delegate = SheetCancelDelegate.shared.register(call: call)
            bridgeVC.present(vc, animated: true)
        }
    }

    // ── Step counter (CMPedometer) ────────────────────────────────────
    @objc func hasStepSensor(_ call: CAPPluginCall) {
        call.resolve(["available": CMPedometer.isStepCountingAvailable()])
    }

    @objc func checkStepPermission(_ call: CAPPluginCall) {
        call.resolve(["granted": CMPedometer.authorizationStatus() == .authorized])
    }

    @objc func requestStepPermission(_ call: CAPPluginCall) {
        // CoreMotion prompts on first query — issue a trivial query to trigger it.
        pedometer.queryPedometerData(from: Date(), to: Date()) { _, _ in }
        call.resolve()
    }

    @objc func startStepCounter(_ call: CAPPluginCall) {
        call.resolve(["started": CMPedometer.isStepCountingAvailable()])
    }

    @objc func stopStepCounter(_ call: CAPPluginCall) { call.resolve() }

    @objc func getStepData(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["stepsToday": 0, "available": false, "history": [:]]); return
        }
        let startOfDay = Calendar.current.startOfDay(for: Date())
        pedometer.queryPedometerData(from: startOfDay, to: Date()) { data, _ in
            call.resolve([
                "stepsToday": data?.numberOfSteps.intValue ?? 0,
                "available": true,
                "history": [:],   // TODO: persist daily totals (UserDefaults/HealthKit)
            ])
        }
    }

    // ── Local notifications ───────────────────────────────────────────
    @objc func requestNotificationPermission(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
            call.resolve()
        }
    }

    @objc func scheduleRetentionNotification(_ call: CAPPluginCall) {
        let id    = call.getInt("id") ?? 0
        let atMs  = call.getDouble("atMs") ?? 0
        let title = call.getString("title") ?? "Discipline 360"
        let body  = call.getString("body") ?? ""
        let fireDate = Date(timeIntervalSince1970: atMs / 1000)
        let interval = max(1, fireDate.timeIntervalSinceNow)

        let content = UNMutableNotificationContent()
        content.title = title
        content.body  = body
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
        let request = UNNotificationRequest(identifier: "retention-\(id)", content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { _ in call.resolve() }
    }

    @objc func cancelRetentionNotification(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["retention-\(id)"])
        call.resolve()
    }

    // ── Safe defaults for everything not yet ported ───────────────────
    // These mirror src/plugins/AppBlocker.ts STUB_IMPL exactly.
    @objc public override func checkPermissions(_ call: CAPPluginCall) {
        call.resolve(["usageStats": false, "overlay": false, "accessibility": false,
                      "deviceAdmin": false, "batteryOptimized": false,
                      "notifications": false, "overlayStuck": false])
    }
    @objc public override func requestPermissions(_ call: CAPPluginCall) {
        call.resolve(["usageStats": false, "overlay": false, "accessibility": false,
                      "deviceAdmin": false, "batteryOptimized": false, "notifications": false])
    }
    @objc func forceResetOverlay(_ call: CAPPluginCall)        { call.resolve(["success": false, "wasStuck": false]) }
    @objc func openUsageAccessSettings(_ call: CAPPluginCall)  { openAppSettings(call) }
    @objc func openOverlaySettings(_ call: CAPPluginCall)      { openAppSettings(call) }
    @objc func openBatterySettings(_ call: CAPPluginCall)      { openAppSettings(call) }
    @objc func openDndSettings(_ call: CAPPluginCall)          { openAppSettings(call) }
    @objc func scheduleAlarm(_ call: CAPPluginCall)            { call.resolve() }  // TODO: UNUserNotificationCenter
    @objc func cancelAlarm(_ call: CAPPluginCall)              { call.resolve() }
    @objc func stopAlarm(_ call: CAPPluginCall)                { call.resolve() }
    @objc func startAlarmGuard(_ call: CAPPluginCall)          { call.resolve() }
    @objc func stopAlarmGuard(_ call: CAPPluginCall)           { call.resolve() }
    @objc func canScheduleExactAlarms(_ call: CAPPluginCall)   { call.resolve(["granted": true]) }
    @objc func requestExactAlarmPermission(_ call: CAPPluginCall) { call.resolve() }
    @objc func canUseFullScreenIntent(_ call: CAPPluginCall)   { call.resolve(["granted": true]) }
    @objc func requestFullScreenIntentPermission(_ call: CAPPluginCall) { call.resolve() }
    @objc func savePdf(_ call: CAPPluginCall)                  { call.resolve(["saved": false]) }  // TODO: UIActivityViewController
    @objc func sharePdf(_ call: CAPPluginCall)                 { call.resolve() }
    @objc func setSystemAlarm(_ call: CAPPluginCall)           { call.resolve(["success": false, "error": "iOS has no system alarm intent"]) }
    @objc func openSystemAlarms(_ call: CAPPluginCall)         { call.resolve() }
    @objc func openAutoStartSettings(_ call: CAPPluginCall)    { call.resolve(["opened": false]) }
    @objc func scheduleDailyRuleAlarm(_ call: CAPPluginCall)   { call.resolve() }
    @objc func getInstalledApps(_ call: CAPPluginCall)         { call.resolve(["apps": []]) }  // Not possible on iOS; use FamilyActivityPicker
    @objc func openManufacturerBatterySettings(_ call: CAPPluginCall) { call.resolve() }
    @objc func enableDeviceAdmin(_ call: CAPPluginCall)        { call.resolve() }
    @objc func disableDeviceAdmin(_ call: CAPPluginCall)       { call.resolve() }
    @objc func startMonitoring(_ call: CAPPluginCall)          { call.resolve(["success": false, "error": "Screen Time API not wired yet"]) }
    @objc func stopMonitoring(_ call: CAPPluginCall)           { call.resolve([:]) }
    @objc func isMonitoring(_ call: CAPPluginCall)             { call.resolve(["active": false, "accessibility": false, "deviceAdmin": false, "batteryOptimized": false]) }
    @objc func getUsageData(_ call: CAPPluginCall)             { call.resolve([:]) }
    @objc func consumePendingCoins(_ call: CAPPluginCall)      { call.resolve(["spent": 0]) }
    @objc func getStrictModeStatus(_ call: CAPPluginCall)      { call.resolve(["enabled": false, "stopRequested": false, "remainingMinutes": 0, "canStop": true]) }
    @objc func getAlarmDismissData(_ call: CAPPluginCall)      { call.resolve(["ymd": "", "tasks": []]) }
    @objc func clearAlarmPendingTasks(_ call: CAPPluginCall)   { call.resolve() }
    @objc func minimizeApp(_ call: CAPPluginCall)              { call.resolve() }  // Not possible on iOS (HIG violation)
    @objc func getUsageHistory(_ call: CAPPluginCall)          { call.resolve(["data": []]) }
    @objc func updateWidgetSummary(_ call: CAPPluginCall)      { call.resolve() }  // TODO: WidgetKit + App Group

    private func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url)
            }
            call.resolve()
        }
    }
}

/// Resolves pickTime with cancelled:true when the user swipes the sheet away.
final class SheetCancelDelegate: NSObject, UIAdaptivePresentationControllerDelegate {
    static let shared = SheetCancelDelegate()
    private var pending: CAPPluginCall?
    func register(call: CAPPluginCall) -> SheetCancelDelegate { pending = call; return self }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        pending?.resolve(["cancelled": true]); pending = nil
    }
}
