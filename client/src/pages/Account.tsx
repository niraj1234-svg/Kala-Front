import React, { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { fetchMyOrders } from '../services/orderApi'
import type { BackendOrder } from '../services/orderApi'
import logoImg from '../assets/logo.png'
import '../styles/Account.css'
import '../styles/OrderTracking.css'

export const Account: React.FC = () => {
  const navigate = useNavigate()
  const { currentUser, isAuthenticated, isLoading, login, register, logout } = useAuth()
  const { mergeGuestCart } = useCart()
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const redirectParam = searchParams.get('redirect')
  const messageParam = searchParams.get('message')
  const portalParam = searchParams.get('portal')

  const [portalType, setPortalType] = useState<'customer' | 'vendor'>(() => {
    return portalParam === 'vendor' ? 'vendor' : 'customer'
  })

  const [activeTab, setActiveTab] = useState<'login' | 'register'>(() => {
    return tabParam === 'register' ? 'register' : 'login'
  })

  // If already authenticated and visiting with redirect, merge any pending guest items then navigate
  useEffect(() => {
    if (!isLoading && isAuthenticated && currentUser && redirectParam) {
      mergeGuestCart(currentUser.id).finally(() => {
        navigate(redirectParam, { replace: true })
      })
    }
  }, [isLoading, isAuthenticated, currentUser, redirectParam, navigate, mergeGuestCart])

  useEffect(() => {
    if (tabParam === 'register' || tabParam === 'login') {
      setActiveTab(tabParam)
    }
  }, [tabParam])

  // Login form state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [forgotNotice, setForgotNotice] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [isLoggingIn, setIsLoggingIn] = useState(false)

  // Register form state
  const [regFirstName, setRegFirstName] = useState('')
  const [regLastName, setRegLastName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [regConfirmPassword, setRegConfirmPassword] = useState('')
  const [showRegPassword, setShowRegPassword] = useState(false)
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false)
  const [regErrors, setRegErrors] = useState<Record<string, string>>({})
  const [isRegistering, setIsRegistering] = useState(false)

  // Live password criteria evaluation
  const passwordCriteria = {
    hasMinLength: regPassword.length >= 8,
    hasUpper: /[A-Z]/.test(regPassword),
    hasLower: /[a-z]/.test(regPassword),
    hasNumber: /[0-9]/.test(regPassword),
    hasSpecial: /[^a-zA-Z0-9]/.test(regPassword),
  }

  const criteriaMetCount = Object.values(passwordCriteria).filter(Boolean).length

  const getPasswordStrength = (): { label: string; score: number; className: string } => {
    if (!regPassword) return { label: 'Empty', score: 0, className: '' }
    if (criteriaMetCount <= 2) return { label: 'Weak', score: 25, className: 'weak' }
    if (criteriaMetCount <= 3) return { label: 'Fair', score: 50, className: 'fair' }
    if (criteriaMetCount <= 4) return { label: 'Good', score: 75, className: 'good' }
    return { label: 'Strong', score: 100, className: 'strong' }
  }

  const passwordStrength = getPasswordStrength()

  // Orders state
  const [orders, setOrders] = useState<BackendOrder[]>([])
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [ordersError, setOrdersError] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    if (!isAuthenticated || !currentUser) return
    setIsLoadingOrders(true)
    setOrdersError(null)
    try {
      const data = await fetchMyOrders()
      setOrders(data)
    } catch (err: any) {
      setOrdersError(err.message || 'Unable to retrieve your orders. Please try again.')
    } finally {
      setIsLoadingOrders(false)
    }
  }, [isAuthenticated, currentUser])

  useEffect(() => {
    if (!isLoading && isAuthenticated && currentUser) {
      loadOrders()
    } else if (!isAuthenticated) {
      setOrders([])
    }
  }, [isLoading, isAuthenticated, currentUser, loadOrders])

  // Safe error mapping helper
  const mapErrorMessage = (rawError?: string, defaultMsg = 'An error occurred.'): string => {
    if (!rawError) return defaultMsg
    const lower = rawError.toLowerCase()
    if (lower.includes('failed to fetch') || lower.includes('fetch failed') || lower.includes('networkerror')) {
      return 'Unable to connect to KALA right now. Please make sure the server is running and try again.'
    }
    return rawError
  }

  // Handle Login submission
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError('')

    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('Please enter both email and password.')
      return
    }

    setIsLoggingIn(true)
    try {
      const result = await login(loginEmail, loginPassword)
      if (result.success) {
        try {
          await mergeGuestCart(result.user?.id)
        } catch (mergeErr) {
          console.warn('[Account] Failed to merge guest cart on login:', mergeErr)
        }
        if (redirectParam) {
          navigate(redirectParam, { replace: true })
        } else if (portalType === 'vendor') {
          navigate('/vendor/dashboard', { replace: true })
        }
      } else {
        setLoginError(mapErrorMessage(result.error, 'Invalid email or password.'))
      }
    } catch (err: any) {
      setLoginError(mapErrorMessage(err?.message, 'Invalid email or password.'))
    } finally {
      setIsLoggingIn(false)
    }
  }

  // Handle Register submission
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const errors: Record<string, string> = {}

    const trimmedFirstName = regFirstName.trim()
    const trimmedLastName = regLastName.trim()
    const trimmedEmail = regEmail.trim()
    const trimmedPhone = regPhone.trim()
    const nameRegex = /^[A-Za-z\s]+$/
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
    const phoneRegex = /^[6-9]\d{9}$/

    // 1. First Name (required, min 2 chars, letters & spaces only)
    if (!trimmedFirstName) {
      errors.firstName = 'First name is required.'
    } else if (trimmedFirstName.length < 2) {
      errors.firstName = 'First name must be at least 2 characters.'
    } else if (!nameRegex.test(trimmedFirstName)) {
      errors.firstName = 'First name can only contain letters and spaces.'
    }

    // 2. Last Name (required, min 2 chars, letters & spaces only)
    if (!trimmedLastName) {
      errors.lastName = 'Last name is required.'
    } else if (trimmedLastName.length < 2) {
      errors.lastName = 'Last name must be at least 2 characters.'
    } else if (!nameRegex.test(trimmedLastName)) {
      errors.lastName = 'Last name can only contain letters and spaces.'
    }

    // 3. Email (required, valid format)
    if (!trimmedEmail) {
      errors.email = 'Email address is required.'
    } else if (!emailRegex.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.'
    }

    // 4. Phone (strictly 10 digits starting with 6, 7, 8, or 9; no +91, spaces, letters, or special chars)
    if (!trimmedPhone) {
      errors.phone = 'Phone number is required.'
    } else if (!phoneRegex.test(trimmedPhone)) {
      errors.phone = 'Please enter a valid 10-digit Indian phone number starting with 6, 7, 8, or 9.'
    }

    // 5. Password (min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character)
    if (!regPassword) {
      errors.password = 'Password is required.'
    } else if (regPassword.length < 8) {
      errors.password = 'Password must be at least 8 characters.'
    } else if (!/[A-Z]/.test(regPassword)) {
      errors.password = 'Password must contain at least one uppercase letter.'
    } else if (!/[a-z]/.test(regPassword)) {
      errors.password = 'Password must contain at least one lowercase letter.'
    } else if (!/[0-9]/.test(regPassword)) {
      errors.password = 'Password must contain at least one number.'
    } else if (!/[^a-zA-Z0-9]/.test(regPassword)) {
      errors.password = 'Password must contain at least one special character.'
    }

    // 6. Confirm Password (required, must match Password)
    if (!regConfirmPassword) {
      errors.confirmPassword = 'Please confirm your password.'
    } else if (regPassword !== regConfirmPassword) {
      errors.confirmPassword = 'Passwords do not match.'
    }

    setRegErrors(errors)
    if (Object.keys(errors).length > 0) {
      return
    }

    setIsRegistering(true)
    try {
      const result = await register({
        firstName: trimmedFirstName,
        lastName: trimmedLastName,
        email: trimmedEmail.toLowerCase(),
        phone: trimmedPhone,
        password: regPassword,
      })

      if (result.success) {
        try {
          await mergeGuestCart(result.user?.id)
        } catch (mergeErr) {
          console.warn('[Account] Failed to merge guest cart on register:', mergeErr)
        }
        if (redirectParam) {
          navigate(redirectParam, { replace: true })
        } else if (portalType === 'vendor') {
          navigate('/vendor/dashboard', { replace: true })
        }
      } else {
        setRegErrors({ banner: mapErrorMessage(result.error, 'Registration failed.') })
      }
    } catch (err: any) {
      setRegErrors({ banner: mapErrorMessage(err?.message, 'Registration failed.') })
    } finally {
      setIsRegistering(false)
    }
  }

  // Initial session hydration loading state
  if (isLoading) {
    return (
      <main className="kala-account-page">
        <div className="kala-container kala-account-loading-wrap">
          <span className="kala-account-emblem" aria-hidden="true">◆</span>
          <p className="kala-account-loading-text">RETRIEVING YOUR ACCOUNT...</p>
        </div>
      </main>
    )
  }

  // --------------------------------------------------------------------------
  // RENDER: NOT AUTHENTICATED (LOGIN / REGISTER VIEW)
  // --------------------------------------------------------------------------
  if (!isAuthenticated || !currentUser) {
    return (
      <main className="kala-account-page">
        <div className="kala-container">
          {/* Header per strict specification */}
          <header className="kala-account-header-luxury">
            <div className="kala-account-header-content">
              <div className="kala-account-header-emblem-wrap">
                <span className="kala-account-header-emblem" aria-hidden="true">◆</span>
                <span className="kala-account-header-eyebrow">CLIENT PRIVILEGES</span>
              </div>
              <h1 className="kala-account-title-main">YOUR KALA ACCOUNT</h1>
              <p className="kala-account-subtitle">Your personal space at KALA.</p>
              <div className="kala-account-header-divider" aria-hidden="true">
                <span className="kala-account-divider-line" />
                <span className="kala-account-divider-diamond">◆</span>
                <span className="kala-account-divider-line" />
              </div>
            </div>
          </header>

          <div className="kala-account-auth-container">
            <div className="kala-account-auth-card">
              {/* Brand Emblem */}
              <div className="kala-account-auth-brand">
                <Link to="/" className="kala-account-auth-logo-link" aria-label="KALA Home">
                  <img src={logoImg} alt="KALA" className="kala-account-auth-logo" />
                </Link>
                <span className="kala-account-auth-brand-label">THE HOUSE OF KALA</span>
              </div>

              {messageParam && (
                <div className="kala-account-banner-notice" role="alert">
                  <span className="kala-account-notice-icon" aria-hidden="true">🔒</span>
                  <span>{messageParam}</span>
                </div>
              )}

              {/* Dual Account Portal Toggle */}
              <div className="kala-account-portal-toggle" role="group" aria-label="Account Type">
                <button
                  type="button"
                  className={`kala-portal-btn ${portalType === 'customer' ? 'active' : ''}`}
                  onClick={() => {
                    setPortalType('customer')
                    setLoginError('')
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <span>Customer Account</span>
                </button>
                <button
                  type="button"
                  className={`kala-portal-btn ${portalType === 'vendor' ? 'active vendor' : ''}`}
                  onClick={() => {
                    setPortalType('vendor')
                    setLoginError('')
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                  <span>Vendor Partner</span>
                </button>
              </div>

              {/* Login / Registration Tabs */}
              <div className="kala-account-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  id="tab-login"
                  aria-selected={activeTab === 'login'}
                  aria-controls="panel-login"
                  className={`kala-account-tab ${activeTab === 'login' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('login')
                    setLoginError('')
                    setRegErrors({})
                  }}
                >
                  LOGIN
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-register"
                  aria-selected={activeTab === 'register'}
                  aria-controls="panel-register"
                  className={`kala-account-tab ${activeTab === 'register' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('register')
                    setLoginError('')
                    setRegErrors({})
                  }}
                >
                  CREATE ACCOUNT
                </button>
                <div
                  className="kala-account-tab-slider"
                  style={{
                    transform: activeTab === 'login' ? 'translateX(0%)' : 'translateX(100%)',
                  }}
                  aria-hidden="true"
                />
              </div>

              {activeTab === 'login' ? (
                <div key="login-pane" id="panel-login" role="tabpanel" aria-labelledby="tab-login" className="kala-account-form-pane">
                  <div className="kala-account-pane-header">
                    <h2 className="kala-account-pane-title">
                      {portalType === 'vendor' ? 'Seller Partner Access' : 'Welcome Back'}
                    </h2>
                    <p className="kala-account-pane-desc">
                      {portalType === 'vendor'
                        ? 'Sign in to access your vendor dashboard, product listings, and order fulfillment.'
                        : 'Sign in to access your saved orders, wardrobe vault, and private consultations.'}
                    </p>
                  </div>

                  {loginError && (
                    <div className="kala-account-banner-error" role="alert">
                      <span className="kala-account-error-icon" aria-hidden="true">✕</span>
                      <span>{loginError}</span>
                    </div>
                  )}

                  {forgotNotice && (
                    <div className="kala-account-banner-info" role="status">
                      <span className="kala-account-info-icon" aria-hidden="true">ℹ</span>
                      <span>To reset your password, please contact our concierge at support@kala.com with your registered email address.</span>
                    </div>
                  )}

                  <form onSubmit={handleLoginSubmit} noValidate className="kala-account-form">
                    <div className="kala-account-form-group">
                      <label htmlFor="loginEmail" className="kala-account-form-label">
                        Email Address <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                            <polyline points="22,6 12,13 2,6" />
                          </svg>
                        </span>
                        <input
                          id="loginEmail"
                          type="email"
                          className="kala-account-input has-icon"
                          placeholder="e.g. yourname@domain.com"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          autoComplete="email"
                        />
                      </div>
                    </div>

                    <div className="kala-account-form-group">
                      <label htmlFor="loginPassword" className="kala-account-form-label">
                        Password <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                        <input
                          id="loginPassword"
                          type={showLoginPassword ? 'text' : 'password'}
                          className="kala-account-input has-icon has-toggle"
                          placeholder="Enter your account password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          autoComplete="current-password"
                        />
                        <button
                          type="button"
                          className="kala-account-password-toggle"
                          onClick={() => setShowLoginPassword(!showLoginPassword)}
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        >
                          {showLoginPassword ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="kala-account-options-row">
                      <label className="kala-account-checkbox-label">
                        <input
                          type="checkbox"
                          className="kala-account-checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                        />
                        <span className="kala-account-checkbox-text">Remember me</span>
                      </label>
                      <button
                        type="button"
                        className="kala-account-forgot-btn"
                        onClick={() => setForgotNotice((prev) => !prev)}
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      className="kala-account-submit-btn"
                      disabled={isLoggingIn}
                    >
                      <span>{isLoggingIn ? 'LOGGING IN...' : 'LOG IN'}</span>
                      <span className="kala-account-btn-arrow" aria-hidden="true">&rarr;</span>
                    </button>
                  </form>

                  <div className="kala-account-switch-wrap">
                    <span className="kala-account-switch-text">New to KALA?</span>
                    <button
                      type="button"
                      className="kala-account-switch-btn"
                      onClick={() => {
                        setActiveTab('register')
                        setLoginError('')
                        setRegErrors({})
                      }}
                    >
                      Create an account
                    </button>
                  </div>

                  <div className="kala-account-vendor-footer">
                    <span className="kala-account-vendor-footer-text">
                      {portalType === 'vendor' ? 'Need to onboard a new brand?' : 'Are you a manufacturer, brand or printer?'}
                    </span>
                    <Link to="/vendor/register" className="kala-account-vendor-footer-link">
                      Register as Vendor &rarr;
                    </Link>
                  </div>
                </div>
              ) : (
                <div key="register-pane" id="panel-register" role="tabpanel" aria-labelledby="tab-register" className="kala-account-form-pane">
                  {portalType === 'vendor' && (
                    <div className="kala-account-vendor-notice-box">
                      <div className="kala-account-vendor-notice-title">
                        ✦ Registering as a Vendor Partner?
                      </div>
                      <p className="kala-account-vendor-notice-desc">
                        Vendors require store names, business categories, and verification approval.
                      </p>
                      <Link to="/vendor/register" className="kala-account-vendor-notice-btn">
                        Go to Vendor Onboarding &rarr;
                      </Link>
                    </div>
                  )}

                  <div className="kala-account-pane-header">
                    <h2 className="kala-account-pane-title">Create Your Account</h2>
                    <p className="kala-account-pane-desc">
                      Join KALA for personalized orders, bespoke commissions, and saved Atelier pieces.
                    </p>
                  </div>

                  {regErrors.banner && (
                    <div className="kala-account-banner-error" role="alert">
                      <span className="kala-account-error-icon" aria-hidden="true">✕</span>
                      <span>{regErrors.banner} </span>
                      {regErrors.banner.includes('already exists') && (
                        <button
                          type="button"
                          className="kala-account-switch-inline-btn"
                          onClick={() => setActiveTab('login')}
                        >
                          Log in here
                        </button>
                      )}
                    </div>
                  )}

                  <form onSubmit={handleRegisterSubmit} noValidate className="kala-account-form">
                    <div className="kala-account-form-grid-two">
                      <div className="kala-account-form-group">
                        <label htmlFor="regFirstName" className="kala-account-form-label">
                          First Name <span className="kala-required" aria-hidden="true">*</span>
                        </label>
                        <div className="kala-account-input-wrap">
                          <span className="kala-account-input-icon" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                              <circle cx="12" cy="7" r="4" />
                            </svg>
                          </span>
                          <input
                            id="regFirstName"
                            type="text"
                            placeholder="e.g. Niraj"
                            className={`kala-account-input has-icon ${regErrors.firstName ? 'has-error' : ''}`}
                            value={regFirstName}
                            onChange={(e) => {
                              setRegFirstName(e.target.value)
                              if (regErrors.firstName) setRegErrors((prev) => ({ ...prev, firstName: '' }))
                            }}
                          />
                        </div>
                        {regErrors.firstName && (
                          <span className="kala-account-field-error">{regErrors.firstName}</span>
                        )}
                      </div>

                      <div className="kala-account-form-group">
                        <label htmlFor="regLastName" className="kala-account-form-label">
                          Last Name <span className="kala-required" aria-hidden="true">*</span>
                        </label>
                        <div className="kala-account-input-wrap">
                          <span className="kala-account-input-icon" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                              <circle cx="12" cy="7" r="4" />
                            </svg>
                          </span>
                          <input
                            id="regLastName"
                            type="text"
                            placeholder="e.g. Dhore"
                            className={`kala-account-input has-icon ${regErrors.lastName ? 'has-error' : ''}`}
                            value={regLastName}
                            onChange={(e) => {
                              setRegLastName(e.target.value)
                              if (regErrors.lastName) setRegErrors((prev) => ({ ...prev, lastName: '' }))
                            }}
                          />
                        </div>
                        {regErrors.lastName && (
                          <span className="kala-account-field-error">{regErrors.lastName}</span>
                        )}
                      </div>
                    </div>

                    <div className="kala-account-form-group">
                      <label htmlFor="regEmail" className="kala-account-form-label">
                        Email Address <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                            <polyline points="22,6 12,13 2,6" />
                          </svg>
                        </span>
                        <input
                          id="regEmail"
                          type="email"
                          placeholder="e.g. niraj@example.com"
                          className={`kala-account-input has-icon ${regErrors.email ? 'has-error' : ''}`}
                          value={regEmail}
                          onChange={(e) => {
                            setRegEmail(e.target.value)
                            if (regErrors.email) setRegErrors((prev) => ({ ...prev, email: '' }))
                          }}
                        />
                      </div>
                      {regErrors.email && (
                        <span className="kala-account-field-error">{regErrors.email}</span>
                      )}
                    </div>

                    <div className="kala-account-form-group">
                      <label htmlFor="regPhone" className="kala-account-form-label">
                        Phone Number (10 Digits) <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                          </svg>
                        </span>
                        <input
                          id="regPhone"
                          type="tel"
                          placeholder="e.g. 9876543210 (10 digits starting with 6-9)"
                          className={`kala-account-input has-icon ${regErrors.phone ? 'has-error' : ''}`}
                          value={regPhone}
                          onChange={(e) => {
                            setRegPhone(e.target.value)
                            if (regErrors.phone) setRegErrors((prev) => ({ ...prev, phone: '' }))
                          }}
                        />
                      </div>
                      {regErrors.phone && (
                        <span className="kala-account-field-error">{regErrors.phone}</span>
                      )}
                    </div>

                    <div className="kala-account-form-group">
                      <label htmlFor="regPassword" className="kala-account-form-label">
                        Password (min 8 chars) <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                        <input
                          id="regPassword"
                          type={showRegPassword ? 'text' : 'password'}
                          placeholder="Create a strong password"
                          className={`kala-account-input has-icon has-toggle ${regErrors.password ? 'has-error' : ''}`}
                          value={regPassword}
                          onChange={(e) => {
                            setRegPassword(e.target.value)
                            if (regErrors.password) setRegErrors((prev) => ({ ...prev, password: '' }))
                          }}
                        />
                        <button
                          type="button"
                          className="kala-account-password-toggle"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRegPassword ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>

                      {regPassword && (
                        <div className="kala-password-strength-luxury" aria-live="polite">
                          <div className="kala-strength-meta">
                            <span className="kala-strength-title">Password Security</span>
                            <span className={`kala-strength-pill ${passwordStrength.className}`}>
                              {passwordStrength.label}
                            </span>
                          </div>
                          <div className="kala-strength-track">
                            <div
                              className={`kala-strength-bar ${passwordStrength.className}`}
                              style={{ width: `${passwordStrength.score}%` }}
                            />
                          </div>
                          <div className="kala-strength-criteria-grid">
                            <div className={`kala-criterion ${passwordCriteria.hasMinLength ? 'met' : ''}`}>
                              <span className="kala-criterion-bullet">{passwordCriteria.hasMinLength ? '✓' : '○'}</span>
                              <span>8+ characters</span>
                            </div>
                            <div className={`kala-criterion ${passwordCriteria.hasUpper ? 'met' : ''}`}>
                              <span className="kala-criterion-bullet">{passwordCriteria.hasUpper ? '✓' : '○'}</span>
                              <span>Uppercase (A-Z)</span>
                            </div>
                            <div className={`kala-criterion ${passwordCriteria.hasLower ? 'met' : ''}`}>
                              <span className="kala-criterion-bullet">{passwordCriteria.hasLower ? '✓' : '○'}</span>
                              <span>Lowercase (a-z)</span>
                            </div>
                            <div className={`kala-criterion ${passwordCriteria.hasNumber ? 'met' : ''}`}>
                              <span className="kala-criterion-bullet">{passwordCriteria.hasNumber ? '✓' : '○'}</span>
                              <span>Number (0-9)</span>
                            </div>
                            <div className={`kala-criterion ${passwordCriteria.hasSpecial ? 'met' : ''}`}>
                              <span className="kala-criterion-bullet">{passwordCriteria.hasSpecial ? '✓' : '○'}</span>
                              <span>Special character</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {regErrors.password && (
                        <span className="kala-account-field-error">{regErrors.password}</span>
                      )}
                    </div>

                    <div className="kala-account-form-group">
                      <label htmlFor="regConfirmPassword" className="kala-account-form-label">
                        Confirm Password <span className="kala-required" aria-hidden="true">*</span>
                      </label>
                      <div className="kala-account-input-wrap">
                        <span className="kala-account-input-icon" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        </span>
                        <input
                          id="regConfirmPassword"
                          type={showRegConfirmPassword ? 'text' : 'password'}
                          placeholder="Re-enter your password to confirm"
                          className={`kala-account-input has-icon has-toggle ${regErrors.confirmPassword ? 'has-error' : ''}`}
                          value={regConfirmPassword}
                          onChange={(e) => {
                            setRegConfirmPassword(e.target.value)
                            if (regErrors.confirmPassword) setRegErrors((prev) => ({ ...prev, confirmPassword: '' }))
                          }}
                        />
                        <button
                          type="button"
                          className="kala-account-password-toggle"
                          onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                          aria-label={showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showRegConfirmPassword ? (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                              <line x1="1" y1="1" x2="23" y2="23" />
                            </svg>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                      {regErrors.confirmPassword && (
                        <span className="kala-account-field-error">{regErrors.confirmPassword}</span>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="kala-account-submit-btn"
                      disabled={isRegistering}
                    >
                      <span>{isRegistering ? 'CREATING ACCOUNT...' : 'CREATE ACCOUNT'}</span>
                      <span className="kala-account-btn-arrow" aria-hidden="true">&rarr;</span>
                    </button>
                  </form>

                  <div className="kala-account-switch-wrap">
                    <span className="kala-account-switch-text">Already have an account?</span>
                    <button
                      type="button"
                      className="kala-account-switch-btn"
                      onClick={() => {
                        setActiveTab('login')
                        setLoginError('')
                        setRegErrors({})
                      }}
                    >
                      Log in
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    )
  }

  // --------------------------------------------------------------------------
  // RENDER: AUTHENTICATED (MY ACCOUNT VIEW)
  // --------------------------------------------------------------------------
  const initials = `${(currentUser.firstName || '').charAt(0)}${(currentUser.lastName || '').charAt(0)}`.toUpperCase() || 'K'

  return (
    <main className="kala-account-page">
      <div className="kala-container">
        {/* Header per strict specification */}
        <header className="kala-account-header-luxury">
          <div className="kala-account-header-content">
            <div className="kala-account-header-emblem-wrap">
              <span className="kala-account-header-emblem" aria-hidden="true">◆</span>
              <span className="kala-account-header-eyebrow">CLIENT DASHBOARD</span>
            </div>
            <h1 className="kala-account-title-main">YOUR KALA ACCOUNT</h1>
            <p className="kala-account-subtitle">Your personal space at KALA.</p>
            <div className="kala-account-header-divider" aria-hidden="true">
              <span className="kala-account-divider-line" />
              <span className="kala-account-divider-diamond">◆</span>
              <span className="kala-account-divider-line" />
            </div>
          </div>
        </header>

        {/* Top Action Ribbon with Customer Welcome and Logout */}
        <div className="kala-account-welcome-ribbon">
          <div className="kala-account-welcome-info">
            <span className="kala-account-welcome-greeting">
              Welcome, <strong className="kala-account-welcome-name">{currentUser.firstName} {currentUser.lastName}</strong>
            </span>
            <span className="kala-account-patron-badge">✦ Registered Client</span>
          </div>
          <button
            type="button"
            className="kala-account-logout-btn"
            onClick={logout}
          >
            <span>LOGOUT</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>

        {/* Vendor Partner Workspace Banner */}
        {(currentUser.role === 'vendor' || (currentUser as any).isVendor) ? (
          <div className="kala-account-vendor-banner active-partner">
            <div className="kala-account-vendor-banner-content">
              <div className="kala-account-vendor-banner-eyebrow">
                ✦ PARTNER WORKSPACE ACTIVE
              </div>
              <div className="kala-account-vendor-banner-title">
                Manage your verified shop, products, orders, and sales payouts.
              </div>
            </div>
            <Link
              to="/vendor/dashboard"
              className="kala-account-vendor-banner-btn"
            >
              Launch Seller Dashboard &rarr;
            </Link>
          </div>
        ) : (
          <div className="kala-account-vendor-banner">
            <div className="kala-account-vendor-banner-content">
              <div className="kala-account-vendor-banner-eyebrow">
                KALA VENDOR NETWORK
              </div>
              <div className="kala-account-vendor-banner-text">
                Are you a custom apparel manufacturer, streetwear brand, or screen printer?
              </div>
            </div>
            <Link
              to="/vendor/register"
              className="kala-account-vendor-link"
            >
              Apply to Sell on KALA &rarr;
            </Link>
          </div>
        )}

        {/* Two-Column Responsive Layout: Profile Details & Orders */}
        <div className="kala-account-dashboard-grid">
          {/* Column 1: Customer Profile Information */}
          <aside className="kala-account-profile-col">
            <section className="kala-account-card kala-account-profile-card" aria-labelledby="profile-title">
              <div className="kala-account-card-header">
                <span className="kala-account-card-emblem" aria-hidden="true">◆</span>
                <h2 id="profile-title" className="kala-account-card-title">
                  CUSTOMER PROFILE
                </h2>
              </div>

              <div className="kala-account-avatar-wrap">
                <div className="kala-account-avatar-monogram" aria-hidden="true">
                  {initials}
                </div>
                <div className="kala-account-avatar-meta">
                  <div className="kala-account-avatar-name">
                    {currentUser.firstName} {currentUser.lastName}
                  </div>
                  <div className="kala-account-avatar-status">
                    <span className="kala-account-status-dot" aria-hidden="true" />
                    <span>Verified Account</span>
                  </div>
                </div>
              </div>

              <div className="kala-account-details-list">
                <div className="kala-account-detail-item">
                  <span className="kala-account-detail-label">Full Name</span>
                  <span className="kala-account-detail-val">
                    {currentUser.firstName} {currentUser.lastName}
                  </span>
                </div>
                <div className="kala-account-detail-item">
                  <span className="kala-account-detail-label">Email Address</span>
                  <span className="kala-account-detail-val">{currentUser.email}</span>
                </div>
                <div className="kala-account-detail-item">
                  <span className="kala-account-detail-label">Registered Phone</span>
                  <span className="kala-account-detail-val">+91 {currentUser.phone}</span>
                </div>
              </div>

              <div className="kala-account-quick-links">
                <span className="kala-account-quick-title">EXPLORE KALA SERVICES</span>
                <div className="kala-account-quick-pills">
                  <Link to="/shop" className="kala-account-quick-pill">Atelier Shop</Link>
                  <Link to="/custom-apparel" className="kala-account-quick-pill">Custom Studio</Link>
                  <Link to="/bespoke" className="kala-account-quick-pill">Bespoke Concierge</Link>
                </div>
              </div>
            </section>
          </aside>

          {/* Column 2: Customer Orders Section */}
          <section className="kala-account-orders-col" aria-labelledby="orders-title">
            <div className="kala-account-orders-header">
              <div>
                <span className="kala-account-orders-eyebrow">CUSTOMER ORDERS</span>
                <h2 id="orders-title" className="kala-account-orders-title">
                  ORDER HISTORY {isLoadingOrders ? '' : `(${orders.length})`}
                </h2>
              </div>
              <Link to="/orders" className="kala-account-view-all-orders-btn">
                <span>VIEW ALL ORDERS</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </div>

            {isLoadingOrders ? (
              <div className="kala-account-orders-loading">
                <span className="kala-account-emblem spin" aria-hidden="true">◆</span>
                <p className="kala-account-loading-text">RETRIEVING YOUR ORDERS...</p>
              </div>
            ) : ordersError ? (
              <div className="kala-account-banner-error" role="alert">
                <span className="kala-account-error-icon" aria-hidden="true">✕</span>
                <span style={{ flex: 1 }}>{ordersError}</span>
                <button
                  type="button"
                  onClick={loadOrders}
                  className="kala-account-retry-btn"
                >
                  RETRY
                </button>
              </div>
            ) : orders.length === 0 ? (
              <div className="kala-account-card kala-account-orders-empty">
                <span className="kala-account-empty-emblem" aria-hidden="true">◆</span>
                <span className="kala-account-empty-eyebrow">NO COMMISSIONS FOUND</span>
                <h3 className="kala-account-empty-title">NO RECENT ORDERS</h3>
                <p className="kala-account-empty-desc">
                  You haven't placed any orders with this account yet. Discover handcrafted garments in our Atelier or commission a custom bulk edition.
                </p>
                <div className="kala-account-empty-actions">
                  <Link to="/shop" className="kala-account-empty-btn-primary">
                    EXPLORE ATELIER
                  </Link>
                  <Link to="/custom-apparel" className="kala-account-empty-btn-secondary">
                    CUSTOM APPAREL
                  </Link>
                </div>
              </div>
            ) : (
              <div className="kala-account-orders-list" role="list">
                {orders.map((order) => {
                  const formattedDate = new Date(order.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })
                  const totalItems = order.items.reduce((acc, item) => acc + item.quantity, 0)
                  const orderTotal = order.pricing?.total ?? 0
                  const statusKey = (order.status || 'pending').toLowerCase()

                  return (
                    <article
                      key={order.orderId}
                      className="kala-account-card kala-account-order-card"
                      role="listitem"
                    >
                      <div className="kala-account-order-card-header">
                        <div className="kala-account-order-id-wrap">
                          <span className="kala-account-order-label">ORDER ID</span>
                          <span className="kala-account-order-id">{order.orderId}</span>
                        </div>
                        <div className="kala-account-order-date">{formattedDate}</div>
                      </div>

                      <div className="kala-account-order-card-body">
                        <div className="kala-account-order-info">
                          <div className="kala-account-order-badge-row">
                            <span className={`kala-status-pill status-${statusKey}`}>
                              <span className="kala-status-dot" aria-hidden="true" />
                              <span>
                                {order.status === 'pending'
                                  ? 'Pending'
                                  : order.status === 'confirmed'
                                  ? 'Confirmed'
                                  : order.status === 'processing'
                                  ? 'Processing'
                                  : order.status === 'shipped'
                                  ? 'Shipped'
                                  : order.status === 'delivered'
                                  ? 'Delivered'
                                  : order.status === 'cancelled'
                                  ? 'Cancelled'
                                  : order.status}
                              </span>
                            </span>
                          </div>
                          <div className="kala-account-order-items-count">
                            {totalItems} {totalItems === 1 ? 'Garment Item' : 'Garment Items'}
                          </div>
                        </div>

                        <div className="kala-account-order-action-col">
                          <div className="kala-account-order-total-price">
                            ₹{orderTotal.toLocaleString('en-IN')}
                          </div>
                          <Link
                            to={`/account/orders/${order.orderId}`}
                            className="kala-account-order-detail-btn"
                          >
                            <span>VIEW ORDER</span>
                            <span aria-hidden="true">&rarr;</span>
                          </Link>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}

export default Account
