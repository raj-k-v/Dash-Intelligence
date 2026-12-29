"""Guardrails for SQL answers over the synthetic Nexora dataset.

This is a local demo boundary, not a tenant authorization mechanism.
"""
from dataclasses import dataclass

import sqlglot
from sqlglot import exp

from app.services.demo_reader import demo_reader_cursor

TABLES = frozenset({'orders', 'order_items', 'customers', 'products', 'subscriptions',
                    'expenses', 'campaigns', 'sales_targets', 'employees'})
FUNCTIONS = frozenset({'count', 'sum', 'avg', 'min', 'max', 'round', 'date_trunc',
                       'extract', 'coalesce', 'nullif', 'lower', 'upper', 'abs'})


@dataclass(frozen=True)
class QueryResult:
    columns: list[str]
    rows: list[tuple]
    tables: tuple[str, ...]


def _prepare_sql(query: str) -> tuple[str, tuple[str, ...]]:
    """Accept a single bounded SELECT over explicitly allowed demo views."""
    if len(query) > 6000 or '--' in query or '/*' in query:
        raise ValueError('Invalid query')
    try:
        statements = sqlglot.parse(query, read='postgres')
    except sqlglot.errors.ParseError as exc:
        raise ValueError('Invalid SQL') from exc
    if len(statements) != 1 or not isinstance(statements[0], exp.Select):
        raise ValueError('Only one SELECT is allowed')
    tree = statements[0]
    forbidden = (exp.Insert, exp.Update, exp.Delete, exp.Command, exp.Copy, exp.Into,
                 exp.With, exp.Union, exp.Intersect, exp.Except, exp.Anonymous)
    if any(isinstance(node, forbidden) for node in tree.walk()):
        raise ValueError('Unsupported SQL operation')
    tables = list(tree.find_all(exp.Table))
    if not tables:
        raise ValueError('A demo view is required')
    for table in tables:
        if table.catalog or table.db.lower() != 'dash_demo' or table.name.lower() not in TABLES:
            raise ValueError('Only approved demo views are allowed')
    for function in tree.find_all(exp.Func):
        # SQLGlot also represents boolean AND/OR and CAST as Func nodes.
        if isinstance(function, (exp.And, exp.Or, exp.Case, exp.If, exp.TimestampTrunc)):
            continue
        if isinstance(function, exp.Cast):
            target = function.args.get('to')
            allowed_types = {'DATE', 'TIMESTAMP', 'TIMESTAMPTZ', 'TEXT', 'VARCHAR',
                             'INTEGER', 'BIGINT', 'SMALLINT', 'DECIMAL', 'DOUBLE', 'FLOAT'}
            if not isinstance(target, exp.DataType) or not isinstance(target.this, exp.DataType.Type) or target.this.value.upper() not in allowed_types:
                raise ValueError('Unsupported cast')
            continue
        if function.sql_name().lower() not in FUNCTIONS:
            raise ValueError('Unsupported function')
    if any(isinstance(node, (exp.Placeholder, exp.Parameter)) for node in tree.walk()):
        raise ValueError('Parameters are not allowed')
    # Outer limit applies even if the generated query specifies a larger limit.
    checked = f'SELECT * FROM ({tree.sql(dialect="postgres")}) AS dash_result LIMIT 100'
    names = tuple(dict.fromkeys(table.name.lower() for table in tables))
    return checked, names


def validate_sql(query: str) -> str:
    checked, _ = _prepare_sql(query)
    return checked


def execute_demo_sql(query: str) -> QueryResult:
    checked, tables = _prepare_sql(query)
    with demo_reader_cursor() as cursor:
        cursor.execute(checked)
        return QueryResult([column.name for column in cursor.description], cursor.fetchall(), tables)
