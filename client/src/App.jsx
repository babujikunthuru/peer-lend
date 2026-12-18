import { useState } from 'react'
import { Link } from 'react-router-dom'
import useAuth from './hooks/useAuth.js'
import './App.css'

export const Icon = ({ name, size = 22, className = '' }) => {
  const paths = {
    arrow: <><path d="M7 17 17 7" /><path d="M7 7h10v10" /></>,
    arrowRight: <><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    heart: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></>,
    hand: <><path d="M8 12V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v9-7a2 2 0 0 1 4 0v9a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L3 13a2 2 0 0 1 3-2.6L8 12Z" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z" /><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" /></>,
    people: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>,
    clock: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
    eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    leaf: <><path d="M20 4c-8 0-14 3-14 10a6 6 0 0 0 6 6c7 0 10-7 8-16Z" /><path d="M4 21c2-5 5-8 11-11" /></>,
    menu: <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
    circleCheck: <><circle cx="12" cy="12" r="10" /><path d="m8 12 3 3 5-6" /></>,
  }

  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}

const navLinks = [
  ['ఎలా పనిచేస్తుంది', '#how-it-works'],
  ['రుణగ్రహీతలు', '#for-borrowers'],
  ['రుణదాతలు', '#for-lenders'],
  ['ప్రయోజనాలు', '#benefits'],
  ['ప్రశ్నలు', '#faq'],
]

function Button({ href, children, variant = 'primary', icon, className = '' }) {
  return (
    <Link className={`button button-${variant} ${className}`} to={href}>
      {children}
      {icon && <Icon name={icon} size={16} />}
    </Link>
  )
}

function Logo() {
  return (
    <Link className="brand" to="/#home" aria-label="PeerLend హోమ్">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path d="M7 24V8h9.5a5.5 5.5 0 0 1 0 11H12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m19 19 6 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </span>
      <span className="brand-word">Peer<span>Lend</span></span>
    </Link>
  )
}

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { user, logout, loading } = useAuth()

  const closeMenu = () => setMenuOpen(false)

  function handleLogout() {
    logout()
    closeMenu()
  }

  function renderAccountActions(mobile = false) {
    if (loading) return null

    if (user) {
      return (
        <>
          <Button href="/dashboard" variant="outline" className={mobile ? 'mobile-dashboard' : 'nav-dashboard'}>
            డాష్‌బోర్డ్
          </Button>
          <button
            className={`button button-primary ${mobile ? 'mobile-logout' : 'nav-logout'}`}
            type="button"
            onClick={handleLogout}
          >
            లాగ్ అవుట్
          </button>
        </>
      )
    }

    return (
      <>
        <Button href="/login" variant="quiet" className={mobile ? 'mobile-login' : ''}>లాగిన్</Button>
        <Button href="/register" className={mobile ? 'mobile-register' : 'nav-register'}>
          నమోదు <Icon name="arrow" size={14} />
        </Button>
      </>
    )
  }

  return (
    <header className="site-header">
      <div className="nav-shell">
        <Logo />
        <button
          className="menu-toggle"
          type="button"
          aria-label={menuOpen ? 'నావిగేషన్ మెనూను మూసివేయండి' : 'నావిగేషన్ మెనూను తెరవండి'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} size={22} />
        </button>
        <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} aria-label="ప్రధాన నావిగేషన్">
          <a className="nav-home" href="#home" onClick={closeMenu}>హోమ్</a>
          {navLinks.map(([label, href]) => (
            <a href={href} key={href} onClick={closeMenu}>{label}</a>
          ))}
          <div className="mobile-nav-actions">
            {renderAccountActions(true)}
          </div>
        </nav>
        <div className="nav-actions">
          {renderAccountActions()}
        </div>
      </div>
    </header>
  )
}

function Hero() {
  const { user } = useAuth()

  return (
    <section className="hero-section" id="home">
      <div className="hero-glow" aria-hidden="true" />
      <div className="hero-layout page-shell">
        <div className="hero-copy">
          <div className="trust-label"><span className="trust-pulse" /> మనుషులే ప్రధానంగా ఉండే రుణ సేవ</div>
          <h1>మంచి రేపటికి<br /><span>కొత్త దారి</span> తెరవండి.</h1>
          <p className="hero-tagline">చిన్న రుణాలు. నిజమైన మనుషులు. మెరుగైన భవిష్యత్తు.</p>
          <p className="hero-description">
            ముందుకు సాగేందుకు మరింత మానవీయమైన మార్గం. పరస్పరం సహాయం చేసుకుంటే
            మంచి ఫలితాలు వస్తాయని నమ్మే సమాజంతో కలవండి.
          </p>
          <div className="hero-actions">
            <Button href={user ? '/dashboard' : '/register'} icon="arrowRight">
              {user ? 'డాష్‌బోర్డ్‌కు వెళ్లండి' : 'ప్రారంభించండి'}
            </Button>
            <Button href="#for-borrowers" variant="outline">రుణాల గురించి తెలుసుకోండి</Button>
          </div>
          {!user && (
            <nav className="home-role-options" aria-label="మీ PeerLend ఖాతాను ఎంచుకోండి">
              <p>మీ ఖాతాలోకి లాగిన్ అవ్వండి</p>
              <div>
                <Link to="/login?role=borrower">రుణగ్రహీత లాగిన్</Link>
                <Link to="/login?role=lender">రుణదాత లాగిన్</Link>
                <Link to="/login?role=admin">అడ్మిన్ లాగిన్</Link>
              </div>
            </nav>
          )}
          <div className="hero-note">
            <span className="avatar-stack" aria-hidden="true">
              <span>J</span><span>M</span><span>A</span>
            </span>
            <span>కాగితాల కంటే మనుషులకే ప్రాధాన్యం.</span>
          </div>
        </div>

        <div className="hero-art phone-showcase" role="img" aria-label="సమాజ డాష్‌బోర్డ్ మరియు స్వాగత ప్రారంభ స్క్రీన్‌తో PeerLend మొబైల్ యాప్ నమూనా">
          <span className="phone-preview-label" aria-hidden="true">యాప్ నమూనా</span>
          <div className="preview-phone preview-phone-dashboard" aria-hidden="true">
            <div className="preview-phone-screen">
              <div className="preview-status-bar"><span>9:41</span><span>● ︱◖</span></div>
              <div className="preview-phone-greeting">
                <span className="preview-profile-mark">P</span>
                <span><small>శుభోదయం,</small><strong>తదుపరి అడుగు.</strong></span>
                <span className="preview-add-mark">+</span>
              </div>
              <div className="preview-balance-card">
                <span className="preview-status-pill"><i /> సమాజం</span>
                  <small>కలిసి సాగుదాం</small>
                  <strong>చిన్న రుణాలు.<br />మంచి రేపు.</strong>
                <span className="preview-card-pattern" />
              </div>
              <div className="preview-section-heading">
                <strong>మన సమాజం</strong>
                <span>అన్నీ</span>
              </div>
              <div className="preview-community-row">
                <span className="preview-community-avatar avatar-sun">✳</span>
                <span className="preview-community-avatar avatar-leaf"><Icon name="leaf" size={15} /></span>
                <span className="preview-community-avatar avatar-heart"><Icon name="heart" size={15} /></span>
                <span className="preview-community-avatar avatar-more">+</span>
              </div>
              <div className="preview-activity-card">
                <div className="preview-section-heading">
                  <strong>మీ ప్రయాణం</strong>
                  <span>•••</span>
                </div>
                <div className="preview-activity-row">
                  <span className="preview-activity-icon"><Icon name="people" size={14} /></span>
                  <span><strong>రుణాలు</strong><small>ముందుకు సాగండి</small></span>
                  <span className="preview-row-arrow">›</span>
                </div>
                <div className="preview-activity-row">
                  <span className="preview-activity-icon"><Icon name="heart" size={14} /></span>
                  <span><strong>సహకారం</strong><small>ఒకరికొకరం తోడు</small></span>
                  <span className="preview-row-arrow">›</span>
                </div>
                <div className="preview-activity-row">
                  <span className="preview-activity-icon"><Icon name="spark" size={14} /></span>
                  <span><strong>మంచి రేపు</strong><small>ఒక్కో అడుగుతో</small></span>
                  <span className="preview-row-arrow">›</span>
                </div>
              </div>
              <div className="preview-phone-tabs">
                <span className="is-selected"><i>⌂</i>హోమ్</span>
                <span><i>♡</i>సమాజం</span>
                <span><i>◷</i>చర్యలు</span>
              </div>
            </div>
          </div>
          <div className="preview-phone preview-phone-welcome" aria-hidden="true">
            <div className="preview-phone-screen">
              <span className="preview-welcome-mark"><Icon name="people" size={19} /></span>
              <span className="preview-welcome-eyebrow">PeerLend</span>
              <strong className="preview-welcome-title">కలిసి ఎదగండి.</strong>
              <span className="preview-welcome-copy">చిన్న సహాయం, గొప్ప మార్పు.</span>
              <span className="preview-welcome-art">
                <span className="preview-art-hill preview-art-hill-back" />
                <span className="preview-art-hill preview-art-hill-front" />
                <span className="preview-art-spark">✳</span>
                <span className="preview-art-leaf"><Icon name="leaf" size={30} /></span>
              </span>
              <span className="preview-welcome-button">ప్రారంభం <span>→</span></span>
              <span className="preview-welcome-footer">చిన్న రుణాలు · మంచి రేపు</span>
            </div>
          </div>
        </div>
      </div>
      <div className="hero-bottom page-shell">
        <span>కలిసి నిర్మించే ఆర్థిక శ్రేయస్సు</span>
        <span className="hero-bottom-line" />
        <span>మంచి మనుషులు. నిజమైన అవకాశాలు.</span>
      </div>
    </section>
  )
}

const steps = [
  {
    number: '01',
    icon: 'eye',
    title: 'మీ దారిని తెలుసుకోండి',
    text: 'మీకు అనువైన వేగంతో రుణ ఎంపికలను పరిశీలించి, ముందున్న మార్గాన్ని అర్థం చేసుకోండి.',
  },
  {
    number: '02',
    icon: 'people',
    title: 'మీ సమాజంతో కలవండి',
    text: 'కలిసి సానుకూల మార్పు తీసుకురావాలనుకునే వ్యక్తులతో అనుసంధానమవ్వండి.',
  },
  {
    number: '03',
    icon: 'spark',
    title: 'ముందుకు సాగండి',
    text: 'స్పష్టమైన అంచనాలతో, మీకు తోడుగా నిలిచే వ్యక్తులతో తదుపరి అడుగు వేయండి.',
  },
]

function SectionHeading({ eyebrow, title, description, align = 'center' }) {
  return (
    <div className={`section-heading heading-${align}`}>
      <p className="section-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {description && <p className="section-description">{description}</p>}
    </div>
  )
}

function HowItWorks() {
  return (
    <section className="section how-section" id="how-it-works">
      <div className="page-shell">
        <SectionHeading
          eyebrow="ముందుకు సాగేందుకు స్పష్టమైన మార్గం"
          title={<>మంచి మార్పు<br className="desktop-break" /> <span>ఒక్కో అడుగుతోనే.</span></>}
          description="ప్రతి దశలో మనుషులకు ప్రాధాన్యతనిచ్చే సరళమైన అనుభవం."
        />
        <div className="steps-grid">
          {steps.map((step) => (
            <article className="step-card" key={step.number}>
              <div className="step-card-top">
                <span className="step-icon"><Icon name={step.icon} size={21} /></span>
                <span className="step-number">{step.number}</span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              <span className="step-card-line" aria-hidden="true" />
            </article>
          ))}
        </div>
        <p className="preview-disclaimer">
          PeerLend ప్రస్తుతం అభివృద్ధి దశలోని నమూనా. ఖాతా, రుణ ప్రక్రియలు అందుబాటులో ఉన్నాయి; చెల్లింపులు అనుకరణ మాత్రమే.
        </p>
      </div>
    </section>
  )
}

function AudienceCard({ id, label, title, description, items, action, variant, icon, href = '/register' }) {
  return (
    <article className={`audience-card audience-${variant}`} id={id}>
      <div className="audience-card-head">
        <span className="audience-icon"><Icon name={icon} size={22} /></span>
        <span className="audience-label">{label}</span>
      </div>
      <h3>{title}</h3>
      <p className="audience-description">{description}</p>
      <ul className="audience-list">
        {items.map((item) => (
          <li key={item}><Icon name="circleCheck" size={17} />{item}</li>
        ))}
      </ul>
      <Button href={href} variant={variant === 'dark' ? 'light' : 'outline'} icon="arrowRight">
        {action}
      </Button>
    </article>
  )
}

function ForEveryone() {
  return (
    <section className="section audience-section">
      <div className="page-shell">
        <SectionHeading
          eyebrow="ప్రతి ఒక్కరికీ చోటుంది"
          title={<>మీ తదుపరి అడుగు. <span>మీ ఇష్టం.</span></>}
          description="మీకు సహాయం కావాలన్నా, ఇతరులకు రుణం ఇవ్వాలన్నా, ఇక్కడ మీకూ చోటుంది."
        />
        <div className="audience-grid">
          <AudienceCard
            id="for-borrowers"
            label="రుణగ్రహీతల కోసం"
            title={<>కొంత వెసులుబాటు<br />చాలా దూరం తీసుకెళ్తుంది.</>}
            description="స్పష్టత, సమాజ సహకారంతో మరింత ఆలోచనాత్మకమైన రుణ అనుభవాన్ని పొందండి."
            items={['మీ ఎంపికలను స్పష్టంగా తెలుసుకోండి', 'మీకు సరైన వేగంతో ముందుకు సాగండి', 'ఎల్లప్పుడూ వ్యక్తిగా గౌరవం పొందండి']}
            action="రుణాలను చూడండి"
            variant="light"
            icon="hand"
            href="#loan-examples"
          />
          <AudienceCard
            id="for-lenders"
            label="రుణదాతల కోసం"
            title={<>ఎవరి జీవితంలోనైనా<br />కొత్త అధ్యాయానికి తోడవండి.</>}
            description="అర్థవంతమైన అడుగులు వేస్తున్న వ్యక్తులకు సమాజ బలంతో అండగా నిలవండి."
            items={['నిజమైన వ్యక్తులు, లక్ష్యాలకు తోడ్పడండి', 'విస్తృత దృక్పథంతో చూడండి', 'కలిసి మార్పు తీసుకురండి']}
            action="రుణదాత లాగిన్"
            variant="dark"
            icon="heart"
            href="/login?role=lender"
          />
        </div>
      </div>
    </section>
  )
}

const loanExamples = [
  {
    category: 'విద్య',
    amount: '₹800',
    title: 'కోర్సు, చదువు సామగ్రి',
    description: 'ఉదాహరణ: ఈ రుణం ద్వారా చెల్లించగల కోర్సు ఫీజులు లేదా చదువు సామగ్రి ఖర్చులను వివరించండి.',
  },
  {
    category: 'ఆరోగ్యం',
    amount: '₹500',
    title: 'వైద్యం, సంరక్షణ ఖర్చులు',
    description: 'ఉదాహరణ: రాబోయే వైద్య సంప్రదింపు, చికిత్స లేదా అవసరమైన సంరక్షణ ఖర్చును వివరించండి.',
  },
  {
    category: 'వ్యవసాయం',
    amount: '₹650',
    title: 'విత్తనాలు, సీజన్ సామగ్రి',
    description: 'ఉదాహరణ: తదుపరి పంట సీజన్‌కు అవసరమైన వ్యవసాయ సామగ్రిని వివరించండి.',
  },
  {
    category: 'చిన్న వ్యాపారం',
    amount: '₹1,000',
    title: 'వ్యాపార సరుకు, పనిముట్లు',
    description: 'ఉదాహరణ: సరుకు నిల్వ లేదా ఉపయోగకరమైన పనిముట్టు మీ పనికి ఎలా తోడ్పడుతుందో వివరించండి.',
  },
]

function LoanExamples() {
  return (
    <section className="section loan-examples-section" id="loan-examples">
      <div className="page-shell">
        <SectionHeading
          eyebrow="మీ అభ్యర్థనకు కొన్ని ఆలోచనలు"
          title={<>ప్రారంభించేందుకు కొన్ని <span>ఉదాహరణలు.</span></>}
          description="మీ అవసరాన్ని, రుణం ఎలా ఉపయోగపడుతుందో వివరించేటప్పుడు ఈ నమూనా సందర్భాలను సూచనగా తీసుకోండి."
        />
        <div className="loan-examples-grid">
          {loanExamples.map((example) => (
            <article className="loan-example-card" key={example.category}>
              <div className="loan-example-topline">
                <span>{example.category}</span>
                <strong>{example.amount}</strong>
              </div>
              <h3>{example.title}</h3>
              <p>{example.description}</p>
            </article>
          ))}
        </div>
        <p className="loan-examples-disclaimer">
          ఇవి కేవలం వివరణాత్మక ఉదాహరణలు మాత్రమే; నిజమైన రుణ అభ్యర్థనలు, ఆఫర్లు లేదా సిఫారసు చేసిన మొత్తాలు కావు.
        </p>
        <div className="loan-examples-action">
          <Button href="/register" icon="arrowRight">మీ అభ్యర్థనను సృష్టించండి</Button>
        </div>
      </div>
    </section>
  )
}

const benefits = [
  {
    icon: 'shield',
    title: 'ప్రతి దశలో స్పష్టత',
    text: 'సరళమైన సూచనలు తరువాత ఏమి చేయాలో ఊహాగానాలు లేకుండా అర్థం చేసుకోవడంలో సహాయపడతాయి.',
  },
  {
    icon: 'people',
    title: 'పత్రాల కంటే మనుషులకే ప్రాధాన్యం',
    text: 'సమాజానికి ప్రాధాన్యతనిచ్చే విధానం నిజ జీవితాలను, పరిస్థితులను ముందుకు తెస్తుంది.',
  },
  {
    icon: 'eye',
    title: 'అర్థవంతమైన పారదర్శకత',
    text: 'స్పష్టమైన అంచనాలు మరింత నమ్మకమైన ఆర్థిక సంబంధానికి మొదటి అడుగు.',
  },
  {
    icon: 'heart',
    title: 'చిన్న సహాయం గొప్ప మార్పు',
    text: 'ప్రతి అనుసంధానం ఎవరికైనా తదుపరి అడుగు వేయడానికి తోడ్పడే అవకాశం.',
  },
]

function Benefits() {
  return (
    <section className="section benefits-section" id="benefits">
      <div className="page-shell benefits-layout">
        <div className="benefits-intro">
          <SectionHeading
            align="left"
            eyebrow="PeerLend ప్రత్యేకత"
            title={<>ఆర్థిక సేవలు మరింత <span>మానవీయంగా</span> ఉండాలి.</>}
            description="ఆర్థిక సహాయం అవగాహనతో మొదలై, సమాజంతో కలిసి ఎదిగే వేదికను నిర్మిస్తున్నాం."
          />
          <Button href="/register" variant="outline" icon="arrowRight">PeerLend గురించి తెలుసుకోండి</Button>
        </div>
        <div className="benefit-grid">
          {benefits.map((benefit, index) => (
            <article className="benefit-item" key={benefit.title}>
              <span className={`benefit-icon benefit-icon-${index + 1}`}><Icon name={benefit.icon} size={20} /></span>
              <h3>{benefit.title}</h3>
              <p>{benefit.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

const principles = [
  ['01', 'మనుషులే ముందు', 'ప్రతి వ్యక్తి ఒక సంఖ్య కంటే ఎంతో విలువైనవారు.'],
  ['02', 'స్పష్టతే రూపకల్పన', 'తదుపరి అడుగు సులభంగా అర్థమయ్యేలా చేయండి.'],
  ['03', 'కలిసి మరింత మెరుగ్గా', 'మన పురోగతిని పంచుకున్నప్పుడు దానికి మరింత విలువ ఉంటుంది.'],
]

function Statistics() {
  return (
    <section className="principles-section" aria-labelledby="principles-title">
      <div className="page-shell">
        <div className="principles-heading">
          <div>
            <p className="section-eyebrow">మా విలువలు</p>
            <h2 id="principles-title">ముఖ్యమైన విషయాలకు<br /><span>మెరుగైన కొలమానం.</span></h2>
          </div>
          <p>మాకు మార్గదర్శకం పెద్ద సంఖ్యలు కావు. వ్యక్తులు గుర్తింపు, సహకారం పొందుతూ తదుపరి అడుగుకు సిద్ధంగా ఉండేలా చేసే చిన్న విషయాలే.</p>
        </div>
        <div className="principles-grid">
          {principles.map(([number, title, text]) => (
            <article className="principle" key={number}>
              <span className="principle-number">{number}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <p className="principles-note">PeerLend అభివృద్ధిలో ఉంది. ఇవి మార్గదర్శక విలువలు మాత్రమే; ప్రత్యక్ష ప్లాట్‌ఫారమ్ గణాంకాలు కావు.</p>
      </div>
    </section>
  )
}

const faqs = [
  {
    question: 'PeerLend అంటే ఏమిటి?',
    answer: 'చిన్న రుణాలు, స్పష్టమైన సమాచారం, ఆర్థిక శ్రేయస్సుపై మరింత మానవీయ దృక్పథం కోసం ప్రజలను కలిపే సమాజ ఆధారిత రుణ అనుభవంగా PeerLend రూపొందుతోంది.',
  },
  {
    question: 'ప్రస్తుతం PeerLend ద్వారా రుణం తీసుకోవచ్చా లేదా ఇవ్వవచ్చా?',
    answer: 'PeerLend అనేది పాత్ర ఆధారిత ఖాతాలు, రుణ ప్రక్రియలతో కూడిన అభివృద్ధి నమూనా. నిధుల విడుదల, తిరిగి చెల్లింపులు అనుకరణ మాత్రమే; నిజంగా డబ్బు బదిలీ కాదు.',
  },
  {
    question: 'PeerLend ఎవరికి ఉపయోగపడుతుంది?',
    answer: 'మరింత సహాయకరమైన రుణ అనుభవం కోరుకునే వారికి, ఇతరులు ముందుకు సాగేందుకు సహాయం చేయాలనుకునే వారికి PeerLend రూపొందుతోంది.',
  },
  {
    question: 'PeerLend పారదర్శకతను ఎలా పాటిస్తుంది?',
    answer: 'స్పష్టత మా రూపకల్పనలో ప్రధాన సూత్రం. ఉత్పత్తి అభివృద్ధి చెందుతున్న కొద్దీ, ప్రజలు అవగాహనతో నిర్ణయాలు తీసుకునేలా ప్రతి దశను సరళమైన భాషలో వివరించాలనుకుంటున్నాం.',
  },
]

function FAQ() {
  return (
    <section className="section faq-section" id="faq">
      <div className="page-shell faq-layout">
        <div className="faq-intro">
          <p className="section-eyebrow">మీ ప్రశ్నలకు సమాధానాలు</p>
          <h2>ఇంకా తెలుసుకోవాలా?<br /><span>మేమున్నాం.</span></h2>
          <p>PeerLend గురించి తరచుగా అడిగే కొన్ని ప్రశ్నలు ఇవి.</p>
          <a className="faq-contact" href="mailto:hello@peerlend.example">ఇంకా ప్రశ్న ఉందా? <span>మమ్మల్ని సంప్రదించండి <Icon name="arrow" size={14} /></span></a>
        </div>
        <div className="faq-list">
          {faqs.map((faq, index) => (
            <details className="faq-item" key={faq.question} open={index === 0}>
              <summary>{faq.question}<span className="faq-plus" aria-hidden="true" /></summary>
              <p>{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

function CallToAction() {
  return (
    <section className="cta-section page-shell" id="get-started">
      <div className="cta-card">
        <div className="cta-decoration cta-decoration-one" aria-hidden="true" />
        <div className="cta-decoration cta-decoration-two" aria-hidden="true" />
        <div className="cta-content">
          <p className="section-eyebrow">కలిసి మెరుగైన భవిష్యత్తును నిర్మిద్దాం</p>
          <h2>మీరు సిద్ధమైనప్పుడు<br />మేమూ సిద్ధమే.</h2>
          <p>మేము సిద్ధమవుతున్నాం. PeerLend ప్రస్తుతం నమూనా దశలో ఉంది; మరింత మానవీయమైన రుణ సేవ త్వరలో అందుబాటులోకి వస్తుంది.</p>
          <div className="cta-actions">
            <Button href="/register" variant="light" icon="arrowRight">ప్రారంభించండి</Button>
            <Button href="/#faq" variant="cta-outline">ప్రశ్నోత్తరాలు చూడండి</Button>
          </div>
          <span className="cta-preview-note">లాగిన్ అవ్వండి లేదా రుణగ్రహీత ఖాతాను సృష్టించండి. నిధుల విడుదల, తిరిగి చెల్లింపులు అనుకరణ మాత్రమే; నిజంగా డబ్బు బదిలీ కాదు.</span>
        </div>
        <div className="cta-art" aria-hidden="true">
          <div className="cta-ring cta-ring-one" />
          <div className="cta-ring cta-ring-two" />
          <div className="cta-leaf"><Icon name="leaf" size={66} /></div>
          <span className="cta-star cta-star-one">✳</span>
          <span className="cta-star cta-star-two">✳</span>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="page-shell footer-main">
        <div className="footer-brand">
          <Logo />
          <p>చిన్న రుణాలు. నిజమైన మనుషులు.<br />మెరుగైన భవిష్యత్తు.</p>
        </div>
        <div className="footer-links">
          <div>
            <span className="footer-heading">తెలుసుకోండి</span>
            <a href="#how-it-works">ఇది ఎలా పనిచేస్తుంది</a>
            <a href="#benefits">ప్రయోజనాలు</a>
            <a href="#faq">ప్రశ్నోత్తరాలు</a>
          </div>
          <div>
            <span className="footer-heading">మీ కోసం</span>
            <a href="#for-borrowers">రుణగ్రహీతలు</a>
            <a href="#for-lenders">రుణదాతలు</a>
            <a href="#get-started">ప్రారంభించండి</a>
          </div>
          <div>
            <span className="footer-heading">మాట్లాడండి</span>
            <a href="mailto:hello@peerlend.example">PeerLend‌ను సంప్రదించండి</a>
            <span className="footer-coming-soon">మరిన్ని సంప్రదింపు మార్గాలు త్వరలో</span>
          </div>
        </div>
      </div>
      <div className="page-shell footer-bottom">
        <span>© 2026 PeerLend. నమ్మకంతో నిర్మితం, సమాజంతో బలోపేతం.</span>
        <span className="footer-preview"><span /> ఉత్పత్తి నమూనా · ప్రత్యక్ష రుణ సేవ కాదు</span>
      </div>
    </footer>
  )
}

function App() {
  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <HowItWorks />
        <ForEveryone />
        <LoanExamples />
        <Benefits />
        <Statistics />
        <FAQ />
        <CallToAction />
      </main>
      <Footer />
    </>
  )
}

export default App
