from pathlib import Path
import sys
import xml.etree.ElementTree as ET

report = Path(sys.argv[1])
if report.exists():
    root = ET.parse(report).getroot()
    for issue in root.findall("issue"):
        if issue.get("severity") not in {"Error", "Fatal"}:
            continue
        print(f"LINT ERROR [{issue.get('id')}]: {issue.get('message')}")
        for location in issue.findall("location"):
            print(f"  {location.get('file')}:{location.get('line', '?')}")
else:
    print("No lint XML report was produced; see the Gradle failure above.")
