import { Logo } from './Brand.jsx'
import '../pages/AuthPages.css'

function AuthLayout({ eyebrow, title, description, children }) {
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Logo />
        <div className="auth-aside-art" aria-hidden="true" />
        <div className="auth-aside-copy">
          <p className="section-eyebrow">చిన్న రుణాలు. నిజమైన మనుషులు. మెరుగైన భవిష్యత్తు.</p>
          <h1>మనమంతా తోడుంటే<br />మంచి భవిష్యత్తు <span>వికసిస్తుంది.</span></h1>
          <p>
            ముందుకు సాగేందుకు PeerLend సమాజానికి ప్రాధాన్యతనిస్తుంది. మీరు ఇక్కడికి రావడం మాకు సంతోషం.
          </p>
        </div>
        <span className="auth-aside-foot">నమ్మకంతో నిర్మితం. సమాజ బలంతో ముందుకు.</span>
      </aside>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><Logo /></div>
          <div className="auth-heading">
            <p className="section-eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  )
}

export default AuthLayout
