import type { Monitor } from '../shared.ts'

// Deliberately returns HTTP 200 in both modes. Only the rendered behaviour changes.
export function report(m: Monitor, broken: boolean, businessDate: string) {
  const date = broken && m.id === 'sales' ? '2000-01-01' : businessDate
  const empty = broken && m.id === 'stock'
  const disabled = broken && m.id === 'billing'
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${m.name}</title>
 <style>
 body{font:17px system-ui;background:#f3f6fc;color:#182740;margin:7% auto;max-width:790px}
 main{padding:40px;background:white;border:1px solid #d4dfea;border-radius:16px}
 header{font-size:13px;letter-spacing:2px;font-weight:bold;color:#465b93}
 h1{margin-bottom:8px}table{width:100%;text-align:left;border-collapse:collapse;margin:34px 0}
 th,td{padding:16px;border-bottom:1px solid #e2e6ef}th{background:#f2f6fb}
 a,button{font:inherit;background:#2649c2;color:white;padding:12px 20px;border:0;border-radius:8px;text-decoration:none}
 button:disabled{background:#d6dcea;color:#525b72}
 </style><main><header>NORTHLINE &nbsp; / &nbsp; ${m.system.toUpperCase()} &nbsp; / &nbsp; DEMO</header>
 <h1>${m.name}</h1>Business date &nbsp; <time>${date}</time>
 <table><thead><tr><th>Region</th><th>Units</th><th>Amount (INR)</th></tr></thead>
 <tbody>${empty ? '' : '<tr><td>South</td><td>126</td><td>25,200</td></tr><tr><td>West</td><td>85</td><td>17,000</td></tr>'}</tbody></table>
 ${empty ? '<p>No rows returned</p>' : ''}
 ${disabled ? '<button disabled>Export CSV</button>' : '<a download="report.csv" href="/report.csv">Export CSV</a>'}
 </main></html>`
}
