import { type ActivityReport } from "@maroni/core";
import { Fragment } from "react";

import { REPORT_CSS } from "./reportStyles";

/**
 * The printable report as a document: who and what it covers, how to read it, totals, a table of
 * the activity and what it leaves out. Plain elements only, styled by its own stylesheet, so that
 * it prints the same from the web app, the desktop app and the gallery.
 *
 * Token names, addresses, hashes, labels and network names come from outside the app. React
 * renders them as text; each sits in its own `<bdi>`, so right-to-left text cannot reorder what
 * stands around it.
 */
export const ActivityReportDocument = ({ report }: { report: ActivityReport }) => (
  <article className="maroni-report" data-testid="activity-report" dir="ltr" lang="en">
    <style>{REPORT_CSS}</style>
    <header>
      <h1>
        Activity of <bdi>{report.subject}</bdi> on <bdi>{report.networkName}</bdi>
      </h1>
      <dl>
        <dt>{report.accounts.length === 1 ? "Account" : "Accounts"}</dt>
        <dd>
          <ul className="maroni-report-accounts">
            {report.accounts.map(({ address, label }) => (
              <li key={address}>
                {label !== null && (
                  <>
                    <bdi>{label}</bdi>
                    {": "}
                  </>
                )}
                <bdi>{address}</bdi>
              </li>
            ))}
          </ul>
        </dd>
        {report.details.map(({ term, description }) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>
              <bdi>{description}</bdi>
            </dd>
          </Fragment>
        ))}
      </dl>
    </header>

    <section>
      <h2>How to read this report</h2>
      <ul data-testid="activity-report-caveats">
        {report.caveats.map(({ kind, text }) => (
          <li key={kind}>{text}</li>
        ))}
      </ul>
    </section>

    {report.noActivity === null ? (
      <>
        <section>
          <h2>Totals</h2>
          {report.totals.length > 0 && (
            <table className="maroni-report-totals" data-testid="activity-report-totals">
              <colgroup>
                <col className="maroni-report-total-asset" />
                <col className="maroni-report-total" />
                <col className="maroni-report-total" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Asset</th>
                  <th className="maroni-report-number" scope="col">
                    Received
                  </th>
                  <th className="maroni-report-number" scope="col">
                    Sent
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.totals.map(({ asset, received, sent }) => (
                  <tr key={asset}>
                    <td>
                      <bdi>{asset}</bdi>
                    </td>
                    <td className="maroni-report-number">{received}</td>
                    <td className="maroni-report-number">{sent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {report.feesPaid !== null && <p>Fees paid: {report.feesPaid} XTZ</p>}
          <p>{report.totalsNote}</p>
        </section>

        <section>
          <h2>Activity</h2>
          <table data-testid="activity-report-rows">
            <colgroup>
              <col className="maroni-report-date" />
              <col className="maroni-report-what" />
              <col className="maroni-report-party" />
              <col className="maroni-report-amount" />
              <col className="maroni-report-asset" />
              <col className="maroni-report-fee" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Date and time</th>
                <th scope="col">What happened (operation)</th>
                <th scope="col">Counterparty</th>
                <th className="maroni-report-number" scope="col">
                  Amount
                </th>
                <th scope="col">Asset</th>
                <th className="maroni-report-number" scope="col">
                  Fee (XTZ)
                </th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => (
                // A row has no identity of its own, and the rows never change while shown.
                <tr key={index}>
                  <td className="maroni-report-nowrap">
                    {row.date}
                    <span className="maroni-report-secondary">{row.time}</span>
                  </td>
                  <td>
                    {row.description}
                    {row.operation !== null && (
                      <bdi className="maroni-report-secondary maroni-report-hash">
                        {row.operation}
                      </bdi>
                    )}
                  </td>
                  <td>
                    {row.counterparty !== null && (
                      <bdi className="maroni-report-id">{row.counterparty}</bdi>
                    )}
                  </td>
                  <td className="maroni-report-number">{row.amount}</td>
                  <td>{row.asset !== null && <bdi>{row.asset}</bdi>}</td>
                  <td className="maroni-report-number">{row.fee}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>
    ) : (
      <section>
        <h2>Activity</h2>
        <p data-testid="activity-report-empty">{report.noActivity}</p>
      </section>
    )}

    <section>
      <h2>Not included in this report</h2>
      <ul data-testid="activity-report-not-included">
        {report.notIncluded.map(item => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  </article>
);
