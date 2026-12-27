import concurrent.futures
import os
import subprocess
import zipfile

ab = "AL AK _ AZ AR CA _ CO CT DE DC FL GA _ HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA _ RI SC SD TN TX UT VT VA _ WA WV WI WY".split()
codes = {s: f"{i:02d}" for i, s in enumerate(ab, 1) if s not in ["_", "AK", "HI"]}


def fetch(s):
    filename = "tiger/" + s + ".zip"
    if not zipfile.is_zipfile(filename):
        url = "https://www2.census.gov/geo/tiger/TIGER2024/" + (
            "STATE/tl_2024_us_state.zip"
            if s == "US"
            else "PRISECROADS/tl_2024_" + codes[s] + "_prisecroads.zip"
        )
        subprocess.run(
            ["curl", "-fsSL", "--retry", "2", url, "-o", filename], check=True
        )
        print(s, os.path.getsize(filename), flush=True)


if __name__ == "__main__":
    os.makedirs("tiger", exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(fetch, ["US", *codes]))
