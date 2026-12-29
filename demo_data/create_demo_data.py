"""Create deterministic synthetic data and source PDFs for Nexora Technologies.

No customer data is used. Run from the repository root:
    python demo_data/create_demo_data.py
"""
from __future__ import annotations

import csv
import json
import random
import textwrap
import uuid
from collections import defaultdict
from datetime import date
from pathlib import Path

RNG = random.Random(240725)
ROOT = Path(__file__).resolve().parent
CSV_DIR = ROOT / "csv"
DOC_DIR = ROOT / "documents"
COMPANY_ID = uuid.uuid5(uuid.NAMESPACE_DNS, "dash-demo-nexora")
NAMESPACE = uuid.uuid5(uuid.NAMESPACE_DNS, "dash-demo-data")
START = date(2024, 1, 1)
MONTHS = [date(year, month, 1) for year in (2024, 2025) for month in range(1, 13)]


def uid(kind: str, value: int | str) -> str:
    return str(uuid.uuid5(NAMESPACE, f"{kind}:{value}"))


def month_add(d: date, months: int) -> date:
    number = d.year * 12 + d.month - 1 + months
    return date(number // 12, number % 12 + 1, 1)


def money(value: float) -> str:
    return f"{value:.2f}"


def write_csv(name: str, rows: list[dict]) -> None:
    path = CSV_DIR / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def pdf_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def make_pdf(path: Path, title: str, sections: list[tuple[str, str]]) -> None:
    """Write a compact, text-only PDF with built-in Helvetica and page numbering."""
    pages: list[list[tuple[str, int]]] = [[]]
    for heading, body in sections:
        lines = [(heading, 15)]
        for paragraph in body.split("\n"):
            lines.extend((line, 10) for line in textwrap.wrap(paragraph, width=88) or [""])
        lines.append(("", 10))
        if len(pages[-1]) + len(lines) > 50:
            pages.append([])
        pages[-1].extend(lines)
    objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""]
    page_ids, content_ids = [], []
    next_id = 3
    for _ in pages:
        page_ids.append(next_id); content_ids.append(next_id + 1); next_id += 2
    objects[1] = "<< /Type /Pages /Kids [" + " ".join(f"{x} 0 R" for x in page_ids) + f"] /Count {len(pages)} >>"
    for page_no, lines in enumerate(pages, 1):
        content = ["BT", "/F1 18 Tf", "72 780 Td", f"({pdf_escape(title)}) Tj", "0 -30 Td"]
        for line, size in lines:
            content.append(f"/F1 {size} Tf")
            content.append(f"({pdf_escape(line)}) Tj")
            content.append("0 -15 Td")
        content.extend(["/F1 9 Tf", f"(Nexora Technologies | Page {page_no}) Tj", "ET"])
        stream = "\n".join(content)
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 {next_id} 0 R >> >> /Contents {content_ids[page_no-1]} 0 R >>")
        objects.append(f"<< /Length {len(stream.encode('latin-1'))} >>\nstream\n{stream}\nendstream")
    objects.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    raw = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(raw.encode("latin-1")))
        raw += f"{index} 0 obj\n{obj}\nendobj\n"
    startxref = len(raw.encode("latin-1"))
    raw += f"xref\n0 {len(objects)+1}\n0000000000 65535 f \n"
    raw += "".join(f"{offset:010d} 00000 n \n" for offset in offsets[1:])
    raw += f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{startxref}\n%%EOF\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw.encode("latin-1"))


def main() -> None:
    CSV_DIR.mkdir(exist_ok=True); DOC_DIR.mkdir(exist_ok=True)
    for directory in DOC_DIR.iterdir() if DOC_DIR.exists() else []:
        if directory.is_dir():
            for file in directory.glob("*.pdf"): file.unlink()

    products = [
        {"id": uid("product", "starter"), "company_id": COMPANY_ID, "sku": "NX-START", "name": "Nexora Starter", "tier": "Starter", "monthly_price": "149.00", "active": "true"},
        {"id": uid("product", "growth"), "company_id": COMPANY_ID, "sku": "NX-GROW", "name": "Nexora Growth", "tier": "Growth", "monthly_price": "399.00", "active": "true"},
        {"id": uid("product", "scale"), "company_id": COMPANY_ID, "sku": "NX-SCALE", "name": "Nexora Scale", "tier": "Scale", "monthly_price": "899.00", "active": "true"},
    ]
    write_csv("companies.csv", [{"id": COMPANY_ID, "name": "Nexora Technologies", "slug": "nexora", "created_at": "2024-01-01T00:00:00Z"}])
    write_csv("products.csv", products)

    first = ["Ava", "Liam", "Maya", "Noah", "Zara", "Ethan", "Priya", "Owen", "Sofia", "Lucas", "Amelia", "Mateo"]
    last = ["Patel", "Chen", "Morgan", "Reed", "Kim", "Walker", "Garcia", "Brooks", "Shah", "Turner"]
    departments = [("Sales", "Account Executive"), ("Marketing", "Growth Specialist"), ("Finance", "Financial Analyst"), ("HR", "People Operations Specialist"), ("Operations", "Operations Manager")]
    employees = []
    for n in range(120):
        department, title = departments[n % len(departments)]
        name = f"{first[n % len(first)]} {last[(n // len(first)) % len(last)]}"
        employees.append({"id": uid("employee", n), "company_id": COMPANY_ID, "employee_number": f"NXE-{n+1:03d}", "full_name": name, "email": f"{name.lower().replace(' ', '.')}@nexora.example", "department": department, "job_title": title, "region": ["North America", "Europe", "Asia Pacific"][n % 3], "start_date": str(date(2021 + n % 3, (n % 12)+1, 1)), "employment_status": "active"})
    write_csv("employees.csv", employees)

    industries = ["Professional Services", "Technology", "Retail", "Healthcare", "Education"]
    regions = ["North America", "Europe", "Asia Pacific"]
    customers, subscriptions, orders, order_items = [], [], [], []
    revenue_by_month, revenue_by_region = defaultdict(float), defaultdict(float)
    for n in range(850):
        signup = month_add(START, RNG.randrange(0, 19))
        plan_index = RNG.choices([0, 1, 2], weights=[50, 38, 12])[0]
        price = float(products[plan_index]["monthly_price"])
        # Churn is deliberately elevated during Oct-Dec 2025 after a policy change.
        churn = None
        if n % 11 == 0: churn = month_add(signup, RNG.randrange(5, 15))
        if 730 <= n < 850 and n % 3 == 0: churn = date(2025, RNG.choice([10, 11, 12]), 1)
        if churn and churn > date(2025, 12, 1): churn = None
        status = "churned" if churn else "active"
        customer_id = uid("customer", n)
        region = regions[n % 3]
        customers.append({"id": customer_id, "company_id": COMPANY_ID, "customer_number": f"NXC-{n+1:04d}", "company_name": f"{['Atlas','Beacon','Cobalt','Delta','Ember'][n%5]} {['Works','Labs','Group','Systems','Partners'][n%5]} {n+1}", "industry": industries[n % len(industries)], "region": region, "plan_code": products[plan_index]["sku"], "billing_cycle": "monthly", "signup_date": str(signup), "status": status, "churn_date": str(churn) if churn else ""})
        subscriptions.append({"id": uid("subscription", n), "company_id": COMPANY_ID, "customer_id": customer_id, "product_id": products[plan_index]["id"], "started_at": str(signup), "ended_at": str(churn) if churn else "", "status": status, "monthly_recurring_revenue": money(price)})
        for month in MONTHS:
            if month < signup or (churn and month >= churn): continue
            amount = price * (0.96 if plan_index == 0 else 1.0)
            order_id = uid("order", f"{n}-{month}")
            orders.append({"id": order_id, "company_id": COMPANY_ID, "customer_id": customer_id, "order_date": str(month), "status": "paid", "total_amount": money(amount)})
            order_items.append({"id": uid("order_item", f"{n}-{month}"), "company_id": COMPANY_ID, "order_id": order_id, "product_id": products[plan_index]["id"], "quantity": 1, "unit_price": money(amount)})
            revenue_by_month[str(month)] += amount; revenue_by_region[(str(month), region)] += amount
    write_csv("customers.csv", customers); write_csv("subscriptions.csv", subscriptions)
    write_csv("orders.csv", orders); write_csv("order_items.csv", order_items)

    expenses, campaigns, targets = [], [], []
    for index, month in enumerate(MONTHS):
        for department, base in [("Sales", 44000), ("Marketing", 28000), ("Finance", 14000), ("HR", 12000), ("Operations", 21000)]:
            rise = 1 + (0.18 if department == "Operations" and index >= 20 else 0) + (0.12 if department == "Marketing" and index >= 18 else 0)
            amount = base * rise + RNG.randint(-1800, 1800)
            expenses.append({"id": uid("expense", f"{month}-{department}"), "company_id": COMPANY_ID, "expense_date": str(month), "department": department, "category": "Operating expense", "amount": money(amount), "description": f"{department} operating expense for {month:%B %Y}"})
        for channel, base in [("Paid Search", 10500), ("LinkedIn", 6500), ("Webinar", 3500)]:
            spend = base * (1.35 if index >= 18 else 1) + RNG.randint(-500, 500)
            leads = int(spend / (42 if index < 18 else 50))
            rate = 0.115 if index < 18 else 0.075
            conversions = max(1, round(leads * rate))
            campaigns.append({"id": uid("campaign", f"{month}-{channel}"), "company_id": COMPANY_ID, "campaign_name": f"{month:%b %Y} {channel}", "channel": channel, "start_date": str(month), "end_date": str(month_add(month, 1)), "spend": money(spend), "leads": leads, "conversions": conversions, "attributed_revenue": money(conversions * 399)})
        for region in regions:
            actual = revenue_by_region[(str(month), region)]
            target = actual * (1.04 if index < 18 else 1.12)
            targets.append({"id": uid("target", f"{month}-{region}"), "company_id": COMPANY_ID, "target_month": str(month), "region": region, "target_revenue": money(target), "actual_revenue": money(actual)})
    write_csv("expenses.csv", expenses); write_csv("campaigns.csv", campaigns); write_csv("sales_targets.csv", targets)

    q3 = sum(revenue_by_month[str(month)] for month in MONTHS[18:21])
    q4 = sum(revenue_by_month[str(month)] for month in MONTHS[21:24])
    q4_churn = sum(1 for row in customers if row["churn_date"] >= "2025-10-01")
    spend_before = sum(float(row["spend"]) for row in campaigns if row["start_date"] < "2025-07-01")
    spend_after = sum(float(row["spend"]) for row in campaigns if row["start_date"] >= "2025-07-01")
    docs = {
        "finance/annual_financial_report.pdf": ("Annual Financial Report 2025", [("Executive summary", f"Nexora completed 2025 with fourth-quarter subscription revenue of ${q4:,.0f}. Third-quarter revenue was ${q3:,.0f}. The business experienced elevated customer losses in the final quarter and higher operating costs in Operations."), ("Finance interpretation", "Revenue figures are calculated from paid orders. Management should distinguish verified revenue facts from proposed actions. Finance recommends investigating retention, pricing friction, and customer-success capacity before changing the growth forecast.")]),
        "finance/budget_allocation.pdf": ("FY2025 Budget Allocation", [("Budget decision", "Marketing investment increased in the second half of 2025 to maintain pipeline generation. Operations capacity was also increased after support workload rose."), ("Control", "Department leaders must obtain Finance approval for material budget reallocations. This document is an approved internal planning record.")]),
        "sales/quarterly_sales_report.pdf": ("Q4 2025 Sales Report", [("Performance", f"Q4 paid subscription revenue was ${q4:,.0f}. The quarter recorded {q4_churn} customer cancellations. Smaller Starter-plan customers accounted for a substantial portion of cancellations."), ("Risk", "Sales teams reported increased objections around refund flexibility. This report is directional context; the database remains the source for exact totals and segment calculations.")]),
        "sales/sales_strategy.pdf": ("Sales Strategy 2025", [("Focus", "Nexora sells subscription-based business management software to mid-sized organisations. Growth and Scale plans are priority offers. Sales must not promise exceptions to the published refund policy."), ("Retention", "Account teams should contact at-risk Starter customers before renewal and record retention risks in the customer-success workflow.")]),
        "marketing/campaign_analysis.pdf": ("Marketing Campaign Analysis", [("Second-half outcome", f"Marketing spend rose from ${spend_before:,.0f} in the first half to ${spend_after:,.0f} in the second half of 2025. Lead conversion weakened as acquisition costs increased."), ("Recommendation", "Prioritise channel-level measurement and test messaging aimed at higher-fit Growth-plan prospects before increasing spend further.")]),
        "marketing/marketing_strategy.pdf": ("Marketing Strategy", [("Objective", "Marketing will build qualified pipeline through paid search, LinkedIn, and webinars. Campaign performance is evaluated using spend, leads, conversions, and attributed revenue."), ("Guardrail", "Do not report attributed revenue as total company revenue; finance order data is authoritative for revenue reporting.")]),
        "hr/employee_handbook.pdf": ("Employee Handbook", [("Workplace policy", "Nexora provides a professional, inclusive workplace. Employees must protect confidential company data and use approved systems for company records."), ("Information access", "Employees may access only information required for their role. Sharing customer information outside approved workflows is prohibited.")]),
        "hr/leave_policy.pdf": ("Leave Policy", [("Annual leave", "Full-time employees receive 25 paid working days of annual leave each calendar year. Requests should normally be submitted at least two weeks before planned leave."), ("Approval", "Managers approve leave based on team coverage. Unused leave is handled according to the employee handbook and applicable employment terms.")]),
        "management/quarterly_board_meeting.pdf": ("Q4 2025 Board Meeting Notes", [("Board discussion", "The board reviewed declining retention among price-sensitive customers, weakening marketing conversion, and rising operational workload. These are risks requiring investigation, not confirmed single causes."), ("Agreed next steps", "Management will analyse churn by segment, compare cancellations with the October refund-policy change, and propose a customer-retention plan with measured results.")]),
        "management/business_expansion_plan.pdf": ("Business Expansion Plan", [("Plan", "Nexora intends to expand selectively in Europe and Asia Pacific after retention metrics stabilise. Expansion decisions must consider support capacity, customer acquisition efficiency, and cash impact."), ("Decision standard", "Management recommendations must clearly label established facts, assumptions, risks, and requested decisions.")]),
        "finance/refund_policy.pdf": ("Refund Policy - Version 2.0", [("Effective date", "Effective 1 October 2025, annual-plan refunds are limited to the first 14 days after purchase. The previous policy allowed review of refund requests for up to 30 days."), ("Purpose", "The change was introduced to make revenue recognition and customer commitments more consistent. Customer-facing teams must use the approved wording and escalate exceptional cases to Finance.")]),
    }
    for relative, (title, sections) in docs.items(): make_pdf(DOC_DIR / relative, title, sections)
    manifest = {"company": "Nexora Technologies", "company_id": str(COMPANY_ID), "period": "2024-01 through 2025-12", "row_counts": {"employees": len(employees), "customers": len(customers), "subscriptions": len(subscriptions), "orders": len(orders), "expenses": len(expenses), "campaigns": len(campaigns), "sales_targets": len(targets)}, "documents": sorted(docs)}
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest["row_counts"], indent=2))


if __name__ == "__main__":
    main()
