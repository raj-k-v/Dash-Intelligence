param(
    [switch]$Reset
)

$ErrorActionPreference = 'Stop'
$tables = @(
    'companies', 'employees', 'products', 'customers', 'subscriptions',
    'orders', 'order_items', 'expenses', 'campaigns', 'sales_targets'
)

if ($Reset) {
    docker compose exec -T db psql -U dash -d dash_intelligence -c "TRUNCATE order_items, orders, subscriptions, sales_targets, campaigns, expenses, customers, products, employees, companies CASCADE"
}

foreach ($table in $tables) {
    $command = "\copy $table FROM '/demo_data/csv/$table.csv' WITH (FORMAT csv, HEADER true)"
    docker compose exec -T db psql -U dash -d dash_intelligence -c $command
}

Write-Host 'Nexora demo CSV data loaded successfully.'
