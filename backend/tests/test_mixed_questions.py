from decimal import Decimal
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import psycopg

from app.services.document_qa import Source, SqlSource, answer_demo_question
from app.services.demo_sql import QueryResult, validate_sql


class Response:
    def __init__(self, content):
        self.content = content

    def raise_for_status(self):
        pass

    def json(self):
        return {'choices': [{'message': {'content': self.content}}]}


class MixedQuestionTests(unittest.TestCase):
    def setUp(self):
        self.settings = SimpleNamespace(groq_api_key='test', groq_model='test', demo_readonly_database_url='configured')
        self.pdf = Source('board.pdf', 1, 'Board risk evidence', 0.9)

    def test_retries_rejected_sql_and_combines_results_with_documents(self):
        question = 'What was paid revenue in Q4 2025 and what risks did the board identify?'
        sql = "SELECT SUM(total_amount) FROM dash_demo.orders WHERE status = 'paid' AND order_date >= DATE '2025-10-01' AND order_date < DATE '2026-01-01'"
        plan = json.dumps({"route": "MIXED", "document_query": "Q4 2025 board risks",
                           "sql_questions": ["Paid revenue in Q4 2025"]})
        responses = [Response(plan), Response('SELECT 1'), Response(sql), Response('Grounded answer [Source 1] [Source 2]')]
        calls = []

        def run_sql(query):
            checked = validate_sql(query)
            calls.append(checked)
            return QueryResult(['revenue'], [(123,)], ('orders',))

        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=responses) as post, \
             patch('app.services.document_qa.execute_demo_sql', side_effect=run_sql), \
             patch('app.services.document_qa.retrieve_demo_sources', return_value=[self.pdf]) as retrieve:
            answer, sources = answer_demo_question(question)

        self.assertEqual(answer, 'Grounded answer [Source 1]')
        self.assertEqual(sources, [self.pdf, SqlSource(('orders',))])
        self.assertEqual(len(calls), 1)
        retrieve.assert_called_once_with("Q4 2025 board risks")
        self.assertEqual(post.call_args_list[1].kwargs['json']['messages'][-1]['content'], 'Paid revenue in Q4 2025')
        final_message = post.call_args_list[-1].kwargs['json']['messages'][-1]['content']
        self.assertIn('Board risk evidence', final_message)
        self.assertIn('123', final_message)

    def test_repeated_rejection_returns_document_evidence_and_discloses_gap(self):
        responses = ['MIXED', 'DELETE FROM dash_demo.orders', 'SELECT * FROM public.orders', 'Board risks only. [Source 1]']
        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=map(Response, responses)) as post, \
             patch('app.services.document_qa.execute_demo_sql', side_effect=validate_sql), \
             patch('app.services.document_qa.retrieve_demo_sources', return_value=[self.pdf]):
            answer, sources = answer_demo_question('Revenue and risks?')

        self.assertEqual(answer, 'Board risks only. [Source 1]')
        self.assertEqual(sources, [self.pdf])
        self.assertIn('No verified database result', post.call_args.kwargs['json']['messages'][-1]['content'])

    def test_valuation_uses_fixed_read_only_inputs_and_decimal_scenarios(self):
        result = QueryResult(['active_subscription_mrr', 'fy2025_paid_revenue'],
                             [(Decimal('100.25'), Decimal('1000'))], ('subscriptions', 'orders'))

        def execute(query):
            self.assertIn('LIMIT 100', validate_sql(query))
            self.assertIn("status = 'active'", query)
            self.assertIn("status = 'paid'", query)
            return result

        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=map(Response, ['VALUATION', 'Illustrative range'])) as post, \
             patch('app.services.document_qa.execute_demo_sql', side_effect=execute) as sql, \
             patch('app.services.document_qa.retrieve_demo_sources', return_value=[self.pdf]):
            answer, sources = answer_demo_question('What could be the valuation of the company?')

        self.assertEqual(answer, 'Illustrative range')
        self.assertEqual(sources, [self.pdf, SqlSource(('subscriptions', 'orders'))])
        self.assertEqual(post.call_count, 2)
        sql.assert_called_once()
        evidence = post.call_args.kwargs['json']['messages'][-1]['content'].split('Evidence for this turn:\n', 1)[1]
        scenarios = json.loads(evidence)['valuation_scenarios']
        self.assertEqual(scenarios['annualized_recurring_revenue'], '1203.00')
        self.assertEqual(scenarios['illustrative_enterprise_values_by_multiple'],
                         {'3x': '3609.00', '5x': '6015.00', '7x': '8421.00'})

    def test_valuation_with_database_offline_can_explain_the_method_without_a_value(self):
        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=map(Response, ['VALUATION', 'ARR is unavailable.'])) as post, \
             patch('app.services.document_qa.execute_demo_sql', side_effect=psycopg.OperationalError), \
             patch('app.services.document_qa.retrieve_demo_sources', return_value=[self.pdf]):
            answer, sources = answer_demo_question('What could be the valuation of the company?')

        self.assertEqual(answer, 'ARR is unavailable.')
        self.assertEqual(sources, [self.pdf])
        final_message = post.call_args.kwargs['json']['messages'][-1]['content']
        self.assertIn('"valuation_scenarios": null', final_message)
        self.assertIn('company database could not provide', final_message)

    def test_general_question_does_not_use_company_data(self):
        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=map(Response, ['CONVERSATION', 'Of course, what are you working on?'])), \
             patch('app.services.document_qa.execute_demo_sql') as sql, \
             patch('app.services.document_qa.retrieve_demo_sources') as retrieve:
            answer, sources = answer_demo_question('Can you help me?')

        self.assertEqual(answer, 'Of course, what are you working on?')
        self.assertEqual(sources, [])
        sql.assert_not_called()
        retrieve.assert_not_called()

    def test_analysis_follow_up_skips_an_unsupported_metric_and_keeps_the_next_result(self):
        plan = json.dumps({"route": "ANALYSIS", "document_query": "Q4 refund change",
                           "sql_questions": ["Cash balance", "Q4 churn count", "Q4 operating costs"]})
        responses = [plan, 'UNSUPPORTED', 'SELECT COUNT(*) FROM dash_demo.customers', 'Retention recommendation']
        history = [{"role": "user", "content": "Tell me about the October refund policy change"}]
        with patch('app.services.document_qa.get_settings', return_value=self.settings), \
             patch('app.services.document_qa.requests.post', side_effect=map(Response, responses)) as post, \
             patch('app.services.document_qa.execute_demo_sql', return_value=QueryResult(['count'], [(51,)], ('customers',))) as sql, \
             patch('app.services.document_qa.retrieve_demo_sources', side_effect=psycopg.OperationalError):
            answer, sources = answer_demo_question('What should we do next?', history)

        self.assertEqual(answer, 'Retention recommendation')
        self.assertEqual(sources, [SqlSource(('customers',))])
        sql.assert_called_once_with('SELECT COUNT(*) FROM dash_demo.customers')
        self.assertIn(history[0], post.call_args_list[0].kwargs['json']['messages'])
        final_message = post.call_args.kwargs['json']['messages'][-1]['content']
        self.assertIn('No verified database result for: Cash balance', final_message)
        self.assertIn('company documents could not be searched', final_message)
        self.assertIn('51', final_message)
