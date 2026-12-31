export default function WeeklyReportTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {headers.map((header, i) => (
              <th key={header} scope="col" className={`px-2 py-1 ${i ? 'text-end' : 'text-start'}`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values], index) => (
            <tr key={index} className="border-t">
              <th scope="row" dir="auto" className="px-2 py-1 text-start font-normal">
                {label}
              </th>
              {values.map((value, i) => (
                <td key={i} className="px-2 py-1 text-end whitespace-nowrap tabular-nums">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
