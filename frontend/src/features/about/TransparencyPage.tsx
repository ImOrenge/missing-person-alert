import React from 'react';
import {OfficialSyncNotice} from '../sync/OfficialSyncStatus';
import sections from './transparency.json';

export default function TransparencyPage() {
  return (
    <div className="c-reading-layout">
      <nav className="c-reading-nav" aria-label="운영 안내 목차">
        <strong>내용 바로가기</strong>
        {sections.map(({id, title}) => <a key={id} href={'#' + id}>{title}</a>)}
      </nav>
      <div className="f-document-page min-w-0 space-y-5">
        {sections.map(({id, title, text, links}) => (
          <section key={id} id={id} aria-labelledby={id + '-title'} className="c-section-panel scroll-mt-24 space-y-3">
            <h2 id={id + '-title'} className="text-lg font-bold text-slate-950">{title}</h2>
            {id === 'status' && <OfficialSyncNotice />}
            {text.map(line => <p key={line} className="leading-7 text-slate-700">{line}</p>)}
            <div className="flex flex-wrap gap-x-5">
              {links.map(([label, href]) => <a key={href} href={href}
                className="inline-flex min-h-11 items-center py-2 font-bold text-[var(--portal-navy-800)] underline underline-offset-4">{label}</a>)}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
