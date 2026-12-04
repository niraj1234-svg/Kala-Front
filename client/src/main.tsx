import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/globals.css'
import App from './App.tsx'

class RootErrorBoundary extends React.Component<React.PropsWithChildren<{}>, { error: Error | null }> {
  constructor(props: any) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: any) {
    console.error('RootErrorBoundary caught:', error, info)
  }
  render() {
    if (this.state.error) {
      return (
        <div id="root-error-boundary-display" style={{ padding: '2rem', background: '#fee2e2', color: '#b91c1c', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold', marginBottom: '1rem' }}>Application Render Error:</h2>
          <h3>{this.state.error.message}</h3>
          <pre style={{ marginTop: '1rem' }}>{this.state.error.stack}</pre>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </RootErrorBoundary>
  </StrictMode>,
)

