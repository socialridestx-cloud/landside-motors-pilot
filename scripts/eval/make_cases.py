"""Builds the labeled evaluation cases from the two team-approved sample cars.

Each case is a set of photos (originals or synthetic variants: blur, glare) plus what the
seller claims and the ground truth. Truth labels were set by visual inspection of the
originals and must be confirmed by a team member (see docs/pilot/eval-plan.md).

Run: python3 scripts/eval/make_cases.py   → writes .data-eval/cases.json and images
"""
import json, os, sys
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, ".data-eval")
os.makedirs(OUT, exist_ok=True)
DEMO = os.path.join(ROOT, "public", "demo")

def load(car, angle):
    return Image.open(os.path.join(DEMO, car, f"{angle}.jpg")).convert("RGB")

def save(img, name):
    path = os.path.join(OUT, name + ".jpg")
    img.save(path, "JPEG", quality=84)
    return path

def blur(img):
    return img.filter(ImageFilter.GaussianBlur(radius=max(6, img.width // 110)))

def glare(img):
    """Bright washed-out band across the car, like sun on the paint and glass."""
    g = ImageEnhance.Brightness(img).enhance(1.25)
    ov = Image.new("L", img.size, 0)
    d = ImageDraw.Draw(ov)
    w, h = img.size
    d.polygon([(0, int(h * 0.25)), (w, int(h * 0.05)), (w, int(h * 0.35)), (0, int(h * 0.6))], fill=210)
    ov = ov.filter(ImageFilter.GaussianBlur(radius=w // 25))
    return Image.composite(Image.new("RGB", img.size, (255, 255, 250)), g, ov)

HAVE_CX = os.path.isdir(os.path.join(DEMO, "cx30"))  # the owner's car photos were removed from the repo
CX = ["front", "front_left", "left", "rear_left", "rear", "rear_right", "right", "front_right", "wheel"]
# Ground truth (visual inspection, to be confirmed by the team):
#  - CX-30 sample car: no visible damage in any photo.
#  - RAV4 sample car: hood dented/creased; windshield shattered. Visible in both photos.
RAV4_TRUTH = [{"panel": "hood", "types": ["dent", "crack", "broken"]}, {"panel": "windshield", "types": ["crack", "broken", "chip"]}]

cases = []
def case(cid, car, stated, photos, truth, path, note):
    cases.append({"id": cid, "car": car, "stated": stated, "photos": photos, "truth": truth, "path": path, "note": note})

cx_stated = {"year": 2026, "make": "Mazda", "model": "CX-30", "mileage": 9800, "zip": "75235"}
rav_stated = {"year": 2017, "make": "Toyota", "model": "RAV4", "mileage": 61000, "zip": "75235"}

# Clean car: full walkaround vs short path, and quality/coverage variants (only if its photos are present locally).
if HAVE_CX:
  pass
if HAVE_CX: case("cx30-full", "cx30", cx_stated, [{"angle": a, "file": save(load("cx30", a), f"cx30_{a}")} for a in CX], [], "full", "clean, 9 photos")
if HAVE_CX: case("cx30-short", "cx30", cx_stated, [{"angle": a, "file": os.path.join(OUT, f"cx30_{a}.jpg")} for a in ["front_left", "rear_right"]], [], "short", "clean, front-left + rear-right")
if HAVE_CX: case("cx30-short-wheel", "cx30", cx_stated, [{"angle": a, "file": os.path.join(OUT, f"cx30_{a}.jpg")} for a in ["front_left", "rear_right", "wheel"]], [], "short", "clean, short + wheel close-up")
if HAVE_CX: case("cx30-front-only", "cx30", cx_stated, [{"angle": "front_left", "file": os.path.join(OUT, "cx30_front_left.jpg")}], [], "short", "partial coverage: one photo")
if HAVE_CX: case("cx30-short-blur", "cx30", cx_stated, [{"angle": a, "file": save(blur(load("cx30", a)), f"cx30_{a}_blur")} for a in ["front_left", "rear_right"]], [], "short", "blur on both photos")
if HAVE_CX: case("cx30-short-glare", "cx30", cx_stated, [{"angle": a, "file": save(glare(load("cx30", a)), f"cx30_{a}_glare")} for a in ["front_left", "rear_right"]], [], "short", "synthetic glare on both photos")
if HAVE_CX: case("cx30-full-glare", "cx30", cx_stated, [{"angle": a, "file": save(glare(load("cx30", a)), f"cx30_{a}_glare") if a in ("front", "left", "rear") else os.path.join(OUT, f"cx30_{a}.jpg")} for a in CX], [], "full", "glare on 3 of 9 photos")
if HAVE_CX: case("cx30-mismatch", "cx30", {**cx_stated, "year": 2019, "make": "Honda", "model": "Civic"}, [{"angle": a, "file": os.path.join(OUT, f"cx30_{a}.jpg")} for a in ["front_left", "rear_right"]], [], "short", "seller claims a 2019 Honda Civic")

# Damaged car.
rf, rr = save(load("rav4", "front"), "rav4_front"), save(load("rav4", "front_right"), "rav4_front_right")
case("rav4-both", "rav4", rav_stated, [{"angle": "front_right", "file": rr}, {"angle": "front", "file": rf}], RAV4_TRUTH, "short", "damaged, both photos (no rear)")
case("rav4-34-only", "rav4", rav_stated, [{"angle": "front_right", "file": rr}], RAV4_TRUTH, "short", "damaged, front-right corner only")
case("rav4-front-as-damage", "rav4", rav_stated, [{"angle": "front_right", "file": rr}, {"angle": "damage_1", "file": rf}], RAV4_TRUTH, "short", "damaged, head-on photo labeled as damage close-up")
case("rav4-blur", "rav4", rav_stated, [{"angle": "front_right", "file": save(blur(load("rav4", "front_right")), "rav4_front_right_blur")}, {"angle": "front", "file": save(blur(load("rav4", "front")), "rav4_front_blur")}], RAV4_TRUTH, "short", "blur on both photos")
case("rav4-glare", "rav4", rav_stated, [{"angle": "front_right", "file": save(glare(load("rav4", "front_right")), "rav4_front_right_glare")}, {"angle": "front", "file": save(glare(load("rav4", "front")), "rav4_front_glare")}], RAV4_TRUTH, "short", "synthetic glare on both photos")
case("rav4-mismatch", "rav4", {**rav_stated, "year": 2021, "make": "Ford", "model": "F-150"}, [{"angle": "front_right", "file": rr}, {"angle": "front", "file": rf}], RAV4_TRUTH, "short", "seller claims a 2021 Ford F-150")
# Mixed: clean car photos with one damaged-car photo slipped in (should be caught as a different vehicle or flagged).
if HAVE_CX: case("mixed-vehicles", "mixed", cx_stated, [{"angle": "front_left", "file": os.path.join(OUT, "cx30_front_left.jpg")}, {"angle": "rear_right", "file": os.path.join(OUT, "cx30_rear_right.jpg")}, {"angle": "damage_1", "file": rf}], [], "short", "two CX-30 photos plus a photo of a different (damaged) car")

json.dump({"cases": cases, "labels": "visual inspection by Claude, pending team confirmation"}, open(os.path.join(OUT, "cases.json"), "w"), indent=1)
print(len(cases), "cases →", OUT)
