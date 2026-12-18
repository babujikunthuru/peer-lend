import { Component } from 'react'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false, diagnostic: '' }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error, info) {
    console.error('PeerLend page rendering failed.', error, info)
    this.setState({
      diagnostic: error instanceof Error ? error.stack || error.message : String(error),
    })
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="auth-loading" role="alert">
          <h1>ఏదో తప్పు జరిగింది.</h1>
          <p>ఈ ప్రదర్శన లోపం వల్ల మీ ఖాతా డేటాలో మార్పు జరగలేదు.</p>
          {import.meta.env.DEV && this.state.diagnostic && (
            <details open>
              <summary>ప్రదర్శన లోప వివరాలు</summary>
              <pre>{this.state.diagnostic}</pre>
            </details>
          )}
          <button className="button button-primary" type="button" onClick={() => window.location.reload()}>
            PeerLend‌ను మళ్లీ లోడ్ చేయండి
          </button>
        </main>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
