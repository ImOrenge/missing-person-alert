import React, { useId } from 'react';
import { Check, PhoneCall, ShieldCheck } from 'lucide-react';
import '../../styles/components/service-access.css';

interface ServiceAccessPanelProps {
  title: string;
  description: string;
  features: string[];
  action: React.ReactNode;
  guidanceTitle?: string;
  emergency?: boolean;
}

export default function ServiceAccessPanel({
  title, description, features, action, guidanceTitle = '이 화면에서 할 수 있는 일', emergency = false,
}: ServiceAccessPanelProps) {
  const headingId = useId();
  return (
    <section className="c-service-panel c-access" aria-labelledby={headingId}>
      <div className="c-service-panel__main">
        <span className="c-service-panel__icon"><ShieldCheck size={26} aria-hidden="true" /></span>
        <div className="c-service-panel__copy"><h2 id={headingId}>{title}</h2><p>{description}</p></div>
        <div className="c-service-panel__actions">{action}</div>
      </div>
      <aside className="c-access__guide">
        <h3>{guidanceTitle}</h3>
        <ul className="c-service-panel__features">{features.map(feature =>
          <li key={feature}><Check size={17} aria-hidden="true" /><span>{feature}</span></li>
        )}</ul>
        {emergency && <a href="tel:112" className="c-access__urgent"><PhoneCall size={17} aria-hidden="true" />112 신고</a>}
      </aside>
    </section>
  );
}
