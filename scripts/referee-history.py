"""Export named VIS assignments for review, without assigning IDs or writing to Supabase.

Usage: python3 scripts/referee-history.py 51 33 34 994 > history.csv
Pass up to ten tournament numbers per batch. For offline use, pipe the saved
GetBeachMatchList XML into this script with --xml and the same numbers.
"""
import argparse
import csv
import subprocess
import sys
import xml.etree.ElementTree as ET

VIS = "https://www.fivb.org/Vis2009/XmlRequest.asmx"
FIELDS = ("No NoTournament LocalDate Status NoReferee1 NoReferee2 Referee1Name "
          "Referee2Name Referee1FederationCode Referee2FederationCode")


def download(numbers):
    requests = ET.Element("Requests")
    for number in numbers:
        request = ET.SubElement(requests, "Request", Type="GetBeachMatchList", Fields=FIELDS)
        ET.SubElement(request, "Filter", NoTournament=str(number))
    return subprocess.check_output([
        "curl", "--fail", "--silent", "--show-error", "--max-time", "60",
        "--get", VIS, "--data-urlencode", "Request=" + ET.tostring(requests, encoding="unicode")
    ])


def assignments(xml, numbers):
    root = ET.fromstring(xml)
    if len(root) != len(numbers) or any(t.tag != "BeachMatches" for t in root):
        raise ValueError("Incomplete VIS response")
    seen = set()
    for number, tournament in zip(numbers, root):
        if len(tournament) != int(tournament.get("NbItems", "-1")):
            raise ValueError(f"Incomplete list for tournament {number}")
        if not len(tournament):
            print(f"No match records for {number}", file=sys.stderr)
        for match in tournament:
            if match.get("NoTournament") != str(number) or not match.get("No"):
                raise ValueError(f"Unexpected match in tournament {number}")
            for role in ("1", "2"):
                name = match.get(f"Referee{role}Name", "").strip()
                vis_id = match.get(f"NoReferee{role}", "").strip()
                key = (number, match.get("No"), role)
                if key in seen or not (name or vis_id):
                    continue
                seen.add(key)
                federation = match.get(f"Referee{role}FederationCode", "")
                yield (*key, match.get("LocalDate"), match.get("Status"), name, federation, vis_id)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("numbers", type=int, nargs="+")
    parser.add_argument("--xml", action="store_true")
    args = parser.parse_args()
    numbers = list(dict.fromkeys(args.numbers))
    if len(numbers) > 10 or min(numbers) < 1:
        parser.error("Use 1 to 10 positive tournament numbers")
    rows = list(assignments(sys.stdin.buffer.read() if args.xml else download(numbers), numbers))
    writer = csv.writer(sys.stdout)
    writer.writerow(("tournament", "match", "role", "date", "status", "name", "federation", "vis_id"))
    for row in rows:
        writer.writerow(["'" + x if isinstance(x, str) and x.startswith(("=", "+", "-", "@")) else x
                         for x in row])
