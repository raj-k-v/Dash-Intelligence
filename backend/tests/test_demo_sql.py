import unittest

from app.services.demo_sql import validate_sql


class DemoSqlValidationTests(unittest.TestCase):
    def test_paid_revenue_date_range(self):
        sql = """SELECT COALESCE(SUM(total_amount), 0) FROM dash_demo.orders
                 WHERE status = 'paid' AND order_date >= DATE '2025-10-01'
                 AND order_date < DATE '2026-01-01'"""
        self.assertIn('LIMIT 100', validate_sql(sql))

    def test_date_trunc_and_conditional_aggregate(self):
        sql = """SELECT DATE_TRUNC('quarter', order_date),
                 SUM(CASE WHEN status = 'paid' THEN total_amount ELSE 0 END)
                 FROM dash_demo.orders GROUP BY 1"""
        self.assertIn('LIMIT 100', validate_sql(sql))

    def test_disallowed_queries_are_rejected(self):
        for sql in ('DELETE FROM dash_demo.orders',
                    'SELECT * FROM public.orders',
                    'SELECT pg_sleep(5) FROM dash_demo.orders',
                    'SELECT CAST(id AS regclass) FROM dash_demo.orders',
                    'SELECT * FROM dash_demo.orders; SELECT 1'):
            with self.subTest(sql=sql), self.assertRaises(ValueError):
                validate_sql(sql)
