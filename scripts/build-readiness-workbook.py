"""
Builds docs/BoloStock_Readiness_Check.xlsx from fixtures/readiness-scenario.json (generated from
lib/demo/scenario.ts) and checks it against fixtures/readiness-app-results.json (captured from the
app's API by scripts/capture-readiness-results.mjs).

Every result in the workbook is an Excel formula. Inputs are blue. Nothing syncs with the live
database: the Checks sheet compares the formulas with results captured from the app.

Usage: python3 scripts/build-readiness-workbook.py
"""
import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
scenario = json.loads((ROOT / "fixtures/readiness-scenario.json").read_text())
app = json.loads((ROOT / "fixtures/readiness-app-results.json").read_text())
S = scenario["inputs"]
OUT = ROOT / "docs/BoloStock_Readiness_Check.xlsx"

FOREST, OAT, SAGE, CHARCOAL, AMBER = "194D43", "F7F7F2", "E3EEE8", "1D302A", "F7E7CB"
FONT = "Arial"
title_font = Font(name=FONT, size=16, bold=True, color=FOREST)
note_font = Font(name=FONT, size=10, italic=True, color="4F5D57")
head_font = Font(name=FONT, size=10, bold=True, color="FFFFFF")
head_fill = PatternFill("solid", fgColor=FOREST)
input_font = Font(name=FONT, size=11, color="0000FF")
link_font = Font(name=FONT, size=11, color="008000")
calc_font = Font(name=FONT, size=11, color="000000")
bold_calc = Font(name=FONT, size=11, bold=True, color=CHARCOAL)
input_fill = PatternFill("solid", fgColor="FFFF00")
sage_fill = PatternFill("solid", fgColor=SAGE)
oat_fill = PatternFill("solid", fgColor=OAT)
thin = Side(style="thin", color="E2E4DC")
box = Border(top=thin, bottom=thin, left=thin, right=thin)
GRAMS = '#,##0" g";-#,##0" g";0" g"'
COUNT = "#,##0"
RUPEES = '"₹"#,##0.00'

wb = Workbook()


def header(ws, row, labels, widths=None):
    for i, label in enumerate(labels, start=1):
        c = ws.cell(row=row, column=i, value=label)
        c.font, c.fill, c.alignment, c.border = head_font, head_fill, Alignment(wrap_text=True, vertical="center"), box
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[chr(64 + i)].width = w


def title(ws, text, sub):
    ws["A1"] = text
    ws["A1"].font = title_font
    ws["A2"] = sub
    ws["A2"].font = note_font
    ws.sheet_view.showGridLines = False


def cell(ws, ref, value, font=calc_font, fmt=None, fill=None):
    c = ws[ref]
    c.value = value
    c.font = font
    c.border = box
    if fmt:
        c.number_format = fmt
    if fill:
        c.fill = fill
    return c


# ---------------------------------------------------------------- Inputs
ws = wb.active
ws.title = "Inputs"
title(ws, "BoloStock: tomorrow's readiness check", "Sample planning data for Saluna Studio (fictional salon). Blue cells are inputs you can change; black cells are formulas.")
ws["A3"] = "Legend: blue text = input · yellow fill = key planning estimate · black = formula · green = linked from another sheet"
ws["A3"].font = note_font

header(ws, 5, ["Product", "Base unit", "Pack name", "Pack size", "Unit cost (₹ per unit)", "Supplier lead time (days)", "Recorded stock at demo start"], [26, 12, 12, 12, 20, 22, 26])
cell(ws, "A6", S["productName"])
cell(ws, "B6", "g")
cell(ws, "C6", "tin")
cell(ws, "D6", S["receiptPackGrams"], input_font, GRAMS)
cell(ws, "E6", 2.8, input_font, RUPEES)
cell(ws, "F6", S["supplierLeadDays"], input_font, COUNT)
cell(ws, "G6", S["openingStockGrams"], input_font, GRAMS)
ws["G6"].comment = Comment("Expected stock from the app's ledger at the start of the demo: opening entry plus 30 days of sample history.", "BoloStock")
ws["E6"].comment = Comment("Catalogue unit cost in the sample data (₹2.80 per gram).", "BoloStock")

ws["A9"] = "Planning estimate"
ws["A9"].font = Font(name=FONT, size=12, bold=True, color=FOREST)
header(ws, 10, ["Service type", "Product", "Estimated use per appointment"])
cell(ws, "A11", S["serviceType"])
cell(ws, "B11", "=A6", link_font)
cell(ws, "C11", S["requiredGramsPerAppointment"], input_font, GRAMS, input_fill)
ws["C11"].comment = Comment("Salon-defined planning estimate, not a measurement. Real use varies by customer.", "BoloStock")

ws["A14"] = "Scenario levers"
ws["A14"].font = Font(name=FONT, size=12, bold=True, color=FOREST)
header(ws, 15, ["Lever", "Value", "Notes"])
levers = [
    ("Lightening appointments booked for tomorrow", S["plannedAppointments"], COUNT, "Sample bookings 219 and 220"),
    ("Bleach used today (the spoken entry)", S["consumedTodayGrams"], GRAMS, S["heroSentence"]),
    ("Hypothetical extra appointments (what-if)", S["extraAppointmentCount"], COUNT, "Not booked; stock unchanged"),
    ("Tins received", 1, COUNT, "One verified delivery"),
]
for i, (label, value, fmt, note) in enumerate(levers):
    r = 16 + i
    cell(ws, f"A{r}", label)
    cell(ws, f"B{r}", value, input_font, fmt)
    cell(ws, f"C{r}", note, note_font)
ws.column_dimensions["A"].width = 44
ws.column_dimensions["C"].width = 52
dv = DataValidation(type="whole", operator="between", formula1="0", formula2="20", showErrorMessage=True, error="Enter a whole number from 0 to 20.")
ws.add_data_validation(dv)
for ref in ("B16", "B18", "B19"):
    dv.add(ref)
dv2 = DataValidation(type="decimal", operator="greaterThanOrEqual", formula1="0", showErrorMessage=True, error="Enter an amount of 0 or more.")
ws.add_data_validation(dv2)
for ref in ("B17", "C11", "G6", "D6"):
    dv2.add(ref)

# ---------------------------------------------------------------- Tomorrow's Plan
ws2 = wb.create_sheet("Tomorrow's Plan")
title(ws2, "Tomorrow's plan", "What tomorrow's booked services are expected to need. Sample planning data.")
header(ws2, 4, ["Service type", "Appointments", "Bleach per appointment", "Total bleach needed", "With what-if appointments", "Total bleach needed (what-if)"], [18, 14, 22, 20, 24, 26])
cell(ws2, "A5", "=Inputs!A11", link_font)
cell(ws2, "B5", "=Inputs!B16", link_font, COUNT)
cell(ws2, "C5", "=Inputs!C11", link_font, GRAMS)
cell(ws2, "D5", "=B5*C5", bold_calc, GRAMS, sage_fill)
cell(ws2, "E5", "=B5+Inputs!B18", calc_font, COUNT)
cell(ws2, "F5", "=E5*C5", bold_calc, GRAMS, sage_fill)
ws2["A7"] = "Total needed = appointments × estimated use per appointment. The what-if adds hypothetical appointments only; nothing is booked."
ws2["A7"].font = note_font

# ---------------------------------------------------------------- Readiness
ws3 = wb.create_sheet("Readiness")
title(ws3, "Readiness", "Recorded stock compared with what tomorrow's services need. Stock is what entries show, not a physical count.")
header(ws3, 4, ["Moment", "Recorded stock", "Bleach needed", "Short", "To spare", "Status", "Suggested next check"], [34, 16, 16, 12, 12, 18, 70])
moments = [
    ("1. Before today's entry", "=Inputs!G6", "='Tomorrow''s Plan'!D5"),
    ("2. After the 40 g usage entry", "=Inputs!G6-Inputs!B17", "='Tomorrow''s Plan'!D5"),
    ("3. What-if: one more appointment", "=B6", "='Tomorrow''s Plan'!F5"),
    ("4. After receiving a tin", "=B6+Inputs!B19*Inputs!D6", "='Tomorrow''s Plan'!D5"),
]
for i, (label, stock, need) in enumerate(moments):
    r = 5 + i
    cell(ws3, f"A{r}", label)
    cell(ws3, f"B{r}", stock, link_font if stock.startswith("=Inputs") else calc_font, GRAMS)
    cell(ws3, f"C{r}", need, link_font, GRAMS)
    cell(ws3, f"D{r}", f"=MAX(0,C{r}-B{r})", bold_calc, GRAMS)
    cell(ws3, f"E{r}", f"=MAX(0,B{r}-C{r})", calc_font, GRAMS)
    cell(ws3, f"F{r}", f'=IF(D{r}>0,"Needs attention","Looks covered")', bold_calc)
    cell(
        ws3,
        f"G{r}",
        f'=IF(D{r}>0,"Check the shelf. Supplier takes "&Inputs!$F$6&" days, so ask for approved supplies before tomorrow; otherwise review the appointments.","No action needed for bleach.")',
        calc_font,
    )
    ws3[f"G{r}"].alignment = Alignment(wrap_text=True, vertical="top")
ws3["A10"] = "Short = max(0, needed − recorded). To spare = max(0, recorded − needed). Moment 3 is hypothetical and does not change stock or bookings."
ws3["A10"].font = note_font

# ---------------------------------------------------------------- Checks
ws4 = wb.create_sheet("Checks")
title(ws4, "Scenarios and checks", f"Workbook formulas compared with results captured from the BoloStock app API ({app['source']}, {app['capturedAt'][:10]}).")
header(ws4, 4, ["Check", "App result (captured)", "Workbook formula", "Match"], [44, 22, 22, 12])
rows = [
    ("Before: recorded stock", app["before"]["available"], "=Readiness!B5"),
    ("Before: needed", app["before"]["required"], "=Readiness!C5"),
    ("Before: to spare", app["before"]["surplus"], "=Readiness!E5"),
    ("After 40 g: recorded stock", app["afterUse"]["available"], "=Readiness!B6"),
    ("After 40 g: needed", app["afterUse"]["required"], "=Readiness!C6"),
    ("After 40 g: short", app["afterUse"]["shortage"], "=Readiness!D6"),
    ("What-if +1: needed", app["withExtra"]["required"], "=Readiness!C7"),
    ("What-if +1: short", app["withExtra"]["shortage"], "=Readiness!D7"),
    ("After tin: recorded stock", app["afterReceipt"]["available"], "=Readiness!B8"),
    ("After tin: to spare", app["afterReceipt"]["surplus"], "=Readiness!E8"),
]
for i, (label, expected, formula) in enumerate(rows):
    r = 5 + i
    cell(ws4, f"A{r}", label)
    cell(ws4, f"B{r}", expected, input_font, GRAMS)
    cell(ws4, f"C{r}", formula, link_font, GRAMS)
    cell(ws4, f"D{r}", f'=IF(B{r}=C{r},"OK","CHECK")', bold_calc)
last = 5 + len(rows) - 1
cell(ws4, f"A{last + 2}", "All checks")
cell(ws4, f"D{last + 2}", f'=IF(COUNTIF(D5:D{last},"OK")={len(rows)},"All OK","CHECK")', bold_calc, fill=sage_fill)
ws4[f"A{last + 4}"] = "App results are typed in from fixtures/readiness-app-results.json; the workbook does not connect to the live database."
ws4[f"A{last + 4}"].font = note_font

for sheet in wb.worksheets:
    for row in sheet.iter_rows():
        for c in row:
            if c.font is None or c.font.name != FONT:
                c.font = Font(name=FONT, size=c.font.size if c.font else 11, bold=c.font.bold if c.font else False, italic=c.font.italic if c.font else False, color=c.font.color if c.font else None)
    sheet.freeze_panes = "A5" if sheet.title != "Inputs" else None

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)

# ---------------------------------------------------------------- Evaluate the formulas independently
from pycel import ExcelCompiler  # noqa: E402

xl = ExcelCompiler(filename=str(OUT))
results = {}
for i, (label, expected, _) in enumerate(rows):
    r = 5 + i
    got = xl.evaluate(f"Checks!C{r}")
    results[label] = (expected, got, xl.evaluate(f"Checks!D{r}"))
summary = xl.evaluate(f"Checks!D{last + 2}")
statuses = [xl.evaluate(f"Readiness!F{r}") for r in range(5, 9)]
print(json.dumps({"file": str(OUT.relative_to(ROOT)), "checks": results, "statuses": statuses, "summary": summary}, indent=1, default=str))
if summary != "All OK":
    raise SystemExit("Workbook does not match the app")
