"""Database-backed analytics for the synthetic Nexora demo."""
from datetime import date

import psycopg
from fastapi import APIRouter, HTTPException

from app.api.access import CurrentMember
from app.services.demo_reader import demo_reader_cursor

router = APIRouter(tags=['analytics'])


@router.get('/demo/analytics')
def analytics(_member: CurrentMember) -> dict:
    try:
        with demo_reader_cursor() as cursor:
            cursor.execute("""SELECT
                (SELECT COALESCE(SUM(total_amount),0) FROM dash_demo.orders WHERE status='paid' AND order_date >= DATE '2025-10-01' AND order_date < DATE '2026-01-01'),
                (SELECT count(*) FROM dash_demo.customers),
                (SELECT count(*) FROM dash_demo.employees WHERE employment_status='active'),
                (SELECT count(*) FROM dash_demo.customers WHERE churn_date >= DATE '2025-10-01' AND churn_date < DATE '2026-01-01'),
                (SELECT count(*) FROM dash_demo.customers WHERE status='active'),
                (SELECT min(order_date) FROM dash_demo.orders),
                (SELECT max(order_date) FROM dash_demo.orders)
            """)
            revenue, customers, employees, churned, active, first, last = cursor.fetchone()
            cursor.execute("""SELECT months.month::date,
                COALESCE(sales.revenue,0), COALESCE(costs.expenses,0),
                COALESCE(marketing.spend,0), COALESCE(marketing.attributed_revenue,0),
                COALESCE(marketing.leads,0), COALESCE(marketing.conversions,0),
                COALESCE(retention.churned,0)
                FROM generate_series(DATE '2024-01-01', DATE '2025-12-01', INTERVAL '1 month') months(month)
                LEFT JOIN (
                    SELECT date_trunc('month',order_date)::date AS month, sum(total_amount) revenue
                    FROM dash_demo.orders WHERE status='paid' GROUP BY 1
                ) sales ON sales.month=months.month
                LEFT JOIN (
                    SELECT date_trunc('month',expense_date)::date AS month, sum(amount) expenses
                    FROM dash_demo.expenses GROUP BY 1
                ) costs ON costs.month=months.month
                LEFT JOIN (
                    SELECT date_trunc('month',start_date)::date AS month, sum(spend) spend,
                           sum(attributed_revenue) attributed_revenue, sum(leads) leads,
                           sum(conversions) conversions
                    FROM dash_demo.campaigns GROUP BY 1
                ) marketing ON marketing.month=months.month
                LEFT JOIN (
                    SELECT date_trunc('month',churn_date)::date AS month, count(*) churned
                    FROM dash_demo.customers WHERE churn_date IS NOT NULL GROUP BY 1
                ) retention ON retention.month=months.month
                ORDER BY months.month""")
            monthly = [
                {'month': row[0].isoformat(), 'revenue': float(row[1]), 'expenses': float(row[2]),
                 'campaign_spend': float(row[3]), 'attributed_revenue': float(row[4]),
                 'leads': int(row[5]), 'conversions': int(row[6]), 'churned': int(row[7])}
                for row in cursor.fetchall()
            ]
            return {
                'revenue': float(revenue), 'customers': int(customers), 'employees': int(employees),
                'churned': int(churned), 'active_customers': int(active),
                'first_order': first.isoformat() if isinstance(first, date) else first,
                'last_order': last.isoformat() if isinstance(last, date) else last,
                'monthly': monthly,
            }
    except psycopg.Error as exc:
        raise HTTPException(status_code=503, detail='Could not load analytics from the read-only database.') from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
