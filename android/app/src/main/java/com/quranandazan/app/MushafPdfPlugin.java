package com.quranandazan.app;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;

@CapacitorPlugin(name = "MushafPdf")
public class MushafPdfPlugin extends Plugin {
    private File file;
    private PdfRenderer pdf;
    private String session;
    private File cachedFile;
    private long expectedSize;

    private void release() {
        if (pdf != null) pdf.close();
        pdf = null;
        if (file != null && file.getName().endsWith(".part")) file.delete();
        file = null;
        session = null;
    }

    private static void pruneCache(File folder, File current) {
        File[] entries = folder.listFiles();
        if (entries == null) return;
        java.util.Arrays.sort(entries, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        int kept = 0;
        for (File entry : entries) {
            if (entry.equals(current)) continue;
            // Retain the two most recent other editions, so switching readers
            // doesn't re-transfer the same PDF across the bridge each time.
            if (entry.getName().endsWith(".pdf") && kept++ < 2) continue;
            entry.delete();
        }
        if (current.isFile()) current.setLastModified(System.currentTimeMillis());
    }

    private boolean active(PluginCall call) {
        if (session != null && session.equals(call.getString("session"))) return true;
        call.reject("Reader closed");
        return false;
    }

    @PluginMethod
    public synchronized void begin(PluginCall call) {
        release();
        try {
            String key = call.getString("key", "");
            if (!key.matches("[0-9a-f]{64}")) throw new IOException("Invalid cache key");
            // JSON numbers under 2^31 arrive as Integer, and PluginCall.getLong
            // returns the default for anything that is not already a Long.
            Object size = call.getData().opt("size");
            expectedSize = size instanceof Number ? ((Number) size).longValue() : 0L;
            if (expectedSize <= 0) throw new IOException("Empty PDF");
            File folder = new File(getContext().getCacheDir(), "mushaf-reader");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Cannot create cache");
            cachedFile = new File(folder, key + ".pdf");
            pruneCache(folder, cachedFile);
            boolean cached = cachedFile.isFile() && cachedFile.length() == expectedSize;
            file = cached ? cachedFile : new File(folder, key + ".part");
            if (!cached) {
                try (FileOutputStream ignored = new FileOutputStream(file)) { }
            }
            session = UUID.randomUUID().toString();
            JSObject result = new JSObject();
            result.put("session", session);
            result.put("cached", cached);
            call.resolve(result);
        } catch (IOException e) { release(); call.reject("Cannot stage PDF", e); }
    }

    @PluginMethod
    public synchronized void append(PluginCall call) {
        if (!active(call)) return;
        if (!file.getName().endsWith(".part")) { call.reject("PDF already cached"); return; }
        try (FileOutputStream out = new FileOutputStream(file, true)) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) { call.reject("Cannot write PDF chunk", e); }
    }

    @PluginMethod
    public synchronized void open(PluginCall call) {
        if (!active(call)) return;
        try {
            if (file.length() != expectedSize) throw new IOException("Incomplete PDF");
            if (file.getName().endsWith(".part")) {
                if (!file.renameTo(cachedFile)) throw new IOException("Cannot commit PDF cache");
                file = cachedFile;
            }
            if (pdf != null) pdf.close();
            pdf = null;
            ParcelFileDescriptor fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
            try { pdf = new PdfRenderer(fd); }
            catch (Exception e) { fd.close(); throw e; }
            JSObject result = new JSObject();
            result.put("pages", pdf.getPageCount());
            call.resolve(result);
        } catch (Exception e) { if (file != null) file.delete(); call.reject("Cannot open PDF", e); }
    }

    @PluginMethod
    public synchronized void render(PluginCall call) {
        if (!active(call)) return;
        try (PdfRenderer.Page page = pdf.openPage(call.getInt("page", 1) - 1)) {
            int width = Math.max(1, Math.min(2048, call.getInt("width", 1080)));
            double scale = Math.min(width / (double) page.getWidth(), 3072.0 / page.getHeight());
            Bitmap bitmap = Bitmap.createBitmap(Math.max(1, (int) Math.round(page.getWidth() * scale)),
                Math.max(1, (int) Math.round(page.getHeight() * scale)), Bitmap.Config.ARGB_8888);
            try {
                bitmap.eraseColor(Color.WHITE);
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                repairRuledPanel(bitmap, call.getInt("lines", 0));
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.JPEG, 92, bytes);
                JSObject result = new JSObject();
                result.put("image", "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                call.resolve(result);
            } finally { bitmap.recycle(); }
        } catch (Exception e) { call.reject("Cannot render PDF page", e); }
    }

    // Android's PdfRenderer cannot draw the PDF's ruled-line tiling pattern and
    // fills the text panel with flat pink (254,161,206) instead. Map pink-tinted
    // pixels back onto the cream page colour (exact for dark text anti-aliased
    // over the pink) and redraw the gold rule under each text line.
    private static final int PK_R = 254, PK_G = 161, PK_B = 206;
    private static final int BG_R = 255, BG_G = 253, BG_B = 246;
    private static final int RULE = 0xFFDDCE96;

    private static void repairRuledPanel(Bitmap bitmap, int lines) {
        int w = bitmap.getWidth(), h = bitmap.getHeight();
        // Work in bounded strips: a 2048 x 3072 page previously allocated an
        // additional 30 MiB int[]/boolean[] pair on top of its bitmap and JPEG.
        int rows = Math.min(128, h);
        int[] px = new int[w * rows];
        java.util.BitSet plain = new java.util.BitSet(w * h);
        int top = h, bottom = -1, left = w, right = -1;
        for (int y0 = 0; y0 < h; y0 += rows) {
            int count = Math.min(rows, h - y0);
            bitmap.getPixels(px, 0, w, 0, y0, w, count);
            for (int i = 0; i < w * count; i++) {
                int c = px[i], r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, b = c & 0xFF;
                if (r <= g + 2 || b <= g + 2) continue;
                if (Math.abs(r - PK_R) < 10 && Math.abs(g - PK_G) < 10 && Math.abs(b - PK_B) < 10) {
                    int x = i % w, y = y0 + i / w;
                    plain.set(y * w + x);
                    top = Math.min(top, y); bottom = Math.max(bottom, y);
                    left = Math.min(left, x); right = Math.max(right, x);
                }
            }
        }
        if (bottom < 0) return;
        boolean[] ruledRows = new boolean[h];
        if (lines > 0 && bottom - top > lines * 4) {
            double slice = (bottom - top + 1) / (double) lines;
            int thick = Math.max(1, (int) Math.round(slice * 0.024));
            for (int k = 1; k <= lines; k++) {
                int end = top + (int) Math.round(k * slice);
                for (int y = Math.max(top, end - thick); y < Math.min(h, end); y++) ruledRows[y] = true;
            }
        }
        for (int y0 = 0; y0 < h; y0 += rows) {
            int count = Math.min(rows, h - y0);
            bitmap.getPixels(px, 0, w, 0, y0, w, count);
            for (int i = 0; i < w * count; i++) {
                int c = px[i], r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, b = c & 0xFF;
                if (r > g + 2 && b > g + 2) {
                    px[i] = 0xFF000000 | (Math.min(255, r * BG_R / PK_R) << 16)
                        | (Math.min(255, g * BG_G / PK_G) << 8) | Math.min(255, b * BG_B / PK_B);
                }
                int x = i % w, y = y0 + i / w;
                if (ruledRows[y] && x >= left && x <= right && plain.get(y * w + x)) px[i] = RULE;
            }
            bitmap.setPixels(px, 0, w, 0, y0, w, count);
        }
    }

    @PluginMethod
    public synchronized void close(PluginCall call) {
        if (session != null && session.equals(call.getString("session"))) release();
        call.resolve();
    }

    @Override
    protected synchronized void handleOnDestroy() { release(); super.handleOnDestroy(); }
}
