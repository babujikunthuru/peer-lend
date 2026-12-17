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
          <h1>Something went wrong.</h1>
          <p>Your account data was not changed by this display error.</p>
          {import.meta.env.DEV && this.state.diagnostic && (
            <details open>
              <summary>Rendering diagnostic</summary>
              <pre>{this.state.diagnostic}</pre>
            </details>
          )}
          <button className="button button-primary" type="button" onClick={() => window.location.reload()}>
            Reload PeerLend
          </button>
        </main>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
