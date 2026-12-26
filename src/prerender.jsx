// Build-time only (scripts/prerender.mjs): renders the public pages to HTML so answer engines and
// search crawlers that don't run JavaScript can read them. In the browser, main.jsx still renders
// the app fresh, so nothing here runs for visitors. Always English (crawlers have no saved language).
import { renderToString } from 'react-dom/server';
import LandingPage from './LandingPage';
import DaycareLanding, { DAYCARE_FAQ, FAQ_VARS as DAYCARE_VARS } from './DaycareLanding';
import ComparePage, { COMPARE_FAQ, FAQ_VARS as COMPARE_VARS } from './ComparePage';
import { plain } from './lib/i18n';
import { DAYCARE_TIERS, SITTER_TIERS } from './lib/plan';

const noop = () => {};
const faq = (list, vars) => list.map(([q, a]) => ({ q, a: plain(a, vars) }));

export const PAGES = [
  { path: '/', file: 'index.html',
    html: () => renderToString(<LandingPage onSitterSignup={noop} onFamilySignup={noop} onDaycareSignup={noop} onLogin={noop}/>) },
  { path: '/daycares', file: 'daycares/index.html',
    title: 'littleloop for daycares · Run your whole center in one app',
    description: 'Daycare software with live ratios, kiosk check-in with parent PINs, daily reports, medications, incidents, billing and parent messages. Built around Missouri licensing rules. From $' + DAYCARE_TIERS[0].monthly + '/mo, 30 days free.',
    faq: faq(DAYCARE_FAQ, DAYCARE_VARS),
    html: () => renderToString(<DaycareLanding onTrial={noop} onLogin={noop}/>) },
  { path: '/compare', file: 'compare/index.html',
    title: 'littleloop · Every feature, side by side',
    description: 'Every littleloop feature for parents, sitters and daycares, and how littleloop compares with Brightwheel, Procare and Care.com on price and getting started.',
    faq: faq(COMPARE_FAQ, COMPARE_VARS),
    html: () => renderToString(<ComparePage onSitterSignup={noop} onFamilySignup={noop} onDaycareTrial={noop} onLogin={noop}/>) },
];

export const PRICES = { daycare: DAYCARE_TIERS, sitter: SITTER_TIERS };
