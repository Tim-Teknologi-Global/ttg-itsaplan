# Weekly PM report

Team owners and managers can configure the report in **Reports → Project Manager → Weekly PM Report**. Settings apply to the team.

## Logged time and utilization

The two share charts group worklogs by project and by worklog author. Share means a percentage of all logged time in the report.

| Setting | Default |
| --- | --- |
| Working schedule | 480 minutes a day, Monday through Friday |
| Standup allowance | 0 minutes per working day |
| Meeting allowance | 0 minutes per week, on Friday |
| Utilization target | 75% |
| Availability source | Scheduled issue estimates |

- Planner holidays and leave reduce capacity. A Planner entry without a daily duration reduces capacity by a full working day.
- Accounted time adds standup and meeting allowances to logged time. Set an allowance to 0 minutes if the team logs those meetings.
- Utilization divides accounted time by capacity. At zero capacity the percentage is undefined.
- The project filter changes logged and planned project hours. Capacity and meeting allowances are team-wide.
- Worklog authors outside the roster can contribute logged time. The report assigns those authors no capacity.

## Availability and forecasts

Availability uses live Planner data for four full weeks starting the first Monday after the selected period.

- The report subtracts meeting allowances and one source of commitments: scheduled issue estimates or Planner bookings.
- Issue estimates are spread across configured workdays in the issue's date range. Issues without a time estimate contribute zero planned hours.
- The report calculates availability and overbooking per person per day. A commitment on a leave day can contribute to overbooking.
- A saved baseline captures the whole team's project estimates and capacity for one Monday–Sunday week. Only one baseline can be saved per week.
- Baselines can be saved through Sunday UTC of the selected week. Comparisons require a saved baseline and a Monday–Friday or Monday–Sunday report range.
- Person comparisons use capacity and accounted time. Project comparisons use estimated and logged hours.
