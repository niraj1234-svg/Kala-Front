import React, { useEffect, useState, useRef } from 'react'
import { BUSINESS_CONFIG } from '../data/businessSlots'
import '../styles/Bespoke.css'

export const Bespoke: React.FC = () => {
  const enquirySectionRef = useRef<HTMLElement>(null)

  // Consultation Form State
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [consultationMode, setConsultationMode] = useState<'Online Video Consultation' | 'In-Person Studio Consultation'>('Online Video Consultation')
  const [garmentType, setGarmentType] = useState('Personalized T-Shirt')
  const [designInspiration, setDesignInspiration] = useState('')
  const [preferredDate, setPreferredDate] = useState('')
  const [additionalMessage, setAdditionalMessage] = useState('')

  // Form State Management
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submittedSummary, setSubmittedSummary] = useState<{
    fullName: string
    garmentType: string
    consultationMode: string
    preferredDate?: string
    designInspiration: string
    whatsAppUrl: string
  } | null>(null)
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.title = 'KALA Bespoke | Request a Private Consultation'
  }, [])

  const scrollToEnquiry = () => {
    const target = enquirySectionRef.current || document.getElementById('bespoke-enquiry-section')
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    const nameInput = document.getElementById('bespoke-name')
    if (nameInput instanceof HTMLInputElement) {
      setTimeout(() => nameInput.focus({ preventScroll: true }), 450)
    }
  }

  const generateBespokeWhatsAppUrl = (data: {
    fullName: string
    garmentType: string
    consultationMode: string
    preferredDate?: string
    designInspiration: string
    additionalMessage?: string
  }) => {
    const parts = [
      'Hello KALA Atelier Concierge,',
      'I would like to request a Private Bespoke Design Consultation.',
      `• Name: ${data.fullName.trim()}`,
      `• Preferred Garment: ${data.garmentType}`,
      `• Mode: ${data.consultationMode}`,
    ]

    if (data.preferredDate && data.preferredDate.trim()) {
      parts.push(`• Preferred Date (subject to studio confirmation): ${data.preferredDate.trim()}`)
    }

    parts.push(`• Design Idea: ${data.designInspiration.trim()}`)

    if (data.additionalMessage && data.additionalMessage.trim()) {
      parts.push(`• Additional Notes: ${data.additionalMessage.trim()}`)
    }

    parts.push('\nI understand private consultations require a paid fee adjustable against an eligible final garment commission.')

    const message = parts.join('\n')
    return `https://wa.me/${BUSINESS_CONFIG.whatsappNumber}?text=${encodeURIComponent(message)}`
  }

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {}

    if (!fullName.trim()) {
      errors.fullName = 'Full name is required.'
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!email.trim() || !emailRegex.test(email.trim())) {
      errors.email = 'Please provide a valid email address.'
    }

    const cleanPhone = phone.replace(/[^0-9]/g, '')
    if (!phone.trim() || cleanPhone.length < 10) {
      errors.phone = 'Please provide a valid 10-digit phone number.'
    }

    if (!designInspiration.trim() || designInspiration.trim().length < 10) {
      errors.designInspiration = 'Please share a brief description of your design idea or vision (min 10 characters).'
    }

    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleConsultationSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!validateForm()) {
      return
    }

    setIsSubmitting(true)

    const whatsAppUrl = generateBespokeWhatsAppUrl({
      fullName,
      garmentType,
      consultationMode,
      preferredDate: preferredDate || undefined,
      designInspiration,
      additionalMessage: additionalMessage || undefined,
    })

    setTimeout(() => {
      setSubmittedSummary({
        fullName,
        garmentType,
        consultationMode,
        preferredDate: preferredDate || undefined,
        designInspiration,
        whatsAppUrl,
      })
      setIsSubmitting(false)
    }, 400)
  }

  const handleResetForm = () => {
    setSubmittedSummary(null)
    setFullName('')
    setEmail('')
    setPhone('')
    setDesignInspiration('')
    setPreferredDate('')
    setAdditionalMessage('')
    setValidationErrors({})
  }

  return (
    <main className="kala-bespoke-studio-page" id="main-content">
      {/* ====================================================================
          SECTION A: MINIMAL HERO (Single Tagline + Single Action Button)
          ==================================================================== */}
      <section className="kala-bespoke-hero-simple" aria-labelledby="bespoke-hero-title">
        <div className="kala-bespoke-container">
          <div className="kala-bespoke-simple-hero-inner">
            <h1 id="bespoke-hero-title" className="kala-bespoke-simple-tagline">
              Made for You. Designed to Be Yours.
            </h1>

            <a
              href="#bespoke-enquiry-section"
              onClick={(e) => {
                e.preventDefault()
                scrollToEnquiry()
              }}
              className="kala-btn-gold kala-bespoke-simple-btn"
              id="start-bespoke-hero-btn"
            >
              <span>REQUEST A PRIVATE CONSULTATION</span>
              <span className="btn-arrow" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION B: REQUEST A PRIVATE CONSULTATION
          ==================================================================== */}
      <section
        className="kala-bespoke-section kala-enquiry-section"
        id="bespoke-enquiry-section"
        ref={enquirySectionRef}
        aria-labelledby="bespoke-form-title"
      >
        <div className="kala-bespoke-container">
          <div className="kala-bespoke-enquiry-wrapper">
            <div className="kala-bespoke-header">
              <span className="kala-bespoke-kicker">INITIATE CONVERSATION</span>
              <h2 id="bespoke-form-title" className="kala-bespoke-title">
                REQUEST A PRIVATE CONSULTATION
              </h2>
              <div className="kala-gold-divider-motif" aria-hidden="true">
                <span className="motif-line" />
                <span className="motif-diamond">❖</span>
                <span className="motif-line" />
              </div>
              <p className="kala-bespoke-subtitle">
                Share your initial inspiration. Our Atelier Concierge will reach out via WhatsApp to schedule your session.
              </p>
            </div>

            {submittedSummary ? (
              <div className="kala-bespoke-success-card" role="status">
                <div className="success-icon-ring">✓</div>
                <h3 className="success-headline">CONSULTATION ENQUIRY PREPARED</h3>
                <p className="success-lead">
                  Thank you, <strong>{submittedSummary.fullName}</strong>. Your consultation details have been organized for our Atelier Concierge.
                </p>

                <div className="consultation-summary-pill">
                  <div className="summary-row">
                    <span className="summary-label">Garment Silhouette</span>
                    <strong className="summary-val">{submittedSummary.garmentType}</strong>
                  </div>
                  <div className="summary-row">
                    <span className="summary-label">Consultation Mode</span>
                    <strong className="summary-val">{submittedSummary.consultationMode}</strong>
                  </div>
                  {submittedSummary.preferredDate && (
                    <div className="summary-row">
                      <span className="summary-label">Preferred Date</span>
                      <strong className="summary-val">
                        {submittedSummary.preferredDate} <span className="unconfirmed-note">(Subject to studio confirmation)</span>
                      </strong>
                    </div>
                  )}
                </div>

                <div className="confirmation-disclaimer">
                  <span>ℹ Note: This inquiry initiates your consultation request. Appointment timing and fee verification are formally confirmed through our Atelier Concierge.</span>
                </div>

                <div className="success-cta-row">
                  <a
                    href={submittedSummary.whatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="kala-btn-whatsapp consultation-cta"
                  >
                    <span>SEND CONSULTATION BRIEF VIA WHATSAPP</span>
                    <span className="btn-icon">💬</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="kala-btn-secondary"
                  >
                    Submit Another Request
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConsultationSubmit} className="kala-bespoke-form" noValidate>
                <div className="kala-form-grid">
                  {/* Full Name */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-name" className="kala-label">
                      Full Name <span className="req">*</span>
                    </label>
                    <input
                      id="bespoke-name"
                      type="text"
                      className={`kala-input ${validationErrors.fullName ? 'has-error' : ''}`}
                      placeholder="e.g. Yashvardhan Singhania"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                    {validationErrors.fullName && (
                      <span className="field-error-text">{validationErrors.fullName}</span>
                    )}
                  </div>

                  {/* Email Address */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-email" className="kala-label">
                      Email Address <span className="req">*</span>
                    </label>
                    <input
                      id="bespoke-email"
                      type="email"
                      className={`kala-input ${validationErrors.email ? 'has-error' : ''}`}
                      placeholder="e.g. yash@domain.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                    {validationErrors.email && (
                      <span className="field-error-text">{validationErrors.email}</span>
                    )}
                  </div>

                  {/* Phone Number */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-phone" className="kala-label">
                      Phone Number <span className="req">*</span>
                    </label>
                    <input
                      id="bespoke-phone"
                      type="tel"
                      className={`kala-input ${validationErrors.phone ? 'has-error' : ''}`}
                      placeholder="e.g. 9876543210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                    {validationErrors.phone && (
                      <span className="field-error-text">{validationErrors.phone}</span>
                    )}
                  </div>

                  {/* Preferred Mode */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-mode" className="kala-label">
                      Preferred Consultation Mode <span className="req">*</span>
                    </label>
                    <select
                      id="bespoke-mode"
                      className="kala-select"
                      value={consultationMode}
                      onChange={(e) => setConsultationMode(e.target.value as 'Online Video Consultation' | 'In-Person Studio Consultation')}
                    >
                      <option value="Online Video Consultation">Online Video Consultation (Google Meet)</option>
                      <option value="In-Person Studio Consultation">In-Person Studio Consultation</option>
                    </select>
                  </div>

                  {/* Garment Type */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-garment" className="kala-label">
                      Garment Type <span className="req">*</span>
                    </label>
                    <select
                      id="bespoke-garment"
                      className="kala-select"
                      value={garmentType}
                      onChange={(e) => setGarmentType(e.target.value)}
                    >
                      <option value="Personalized T-Shirt">Personalized T-Shirt (Combed Ringspun Cotton)</option>
                      <option value="Oversized Streetwear Tee">Oversized Streetwear Tee (240 GSM Drop-Shoulder)</option>
                      <option value="Heavyweight Fleece Hoodie">Heavyweight Fleece Hoodie (380 GSM)</option>
                      <option value="Embroidered Garment">Embroidered Art Garment (Hand / Machine Stitch)</option>
                      <option value="Special Occasion Apparel">Special Occasion &amp; Milestone Apparel</option>
                      <option value="Other Custom Commission">Other One-of-a-Kind Commission</option>
                    </select>
                  </div>

                  {/* Preferred Date (Optional) */}
                  <div className="kala-field">
                    <label htmlFor="bespoke-date" className="kala-label">
                      Preferred Date <span className="opt">(Optional — Subject to Studio Confirmation)</span>
                    </label>
                    <input
                      id="bespoke-date"
                      type="date"
                      className="kala-input"
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                    />
                    <span className="field-helper-text">
                      Preferred dates are subject to calendar availability and formal studio confirmation.
                    </span>
                  </div>
                </div>

                {/* Design Idea / Inspiration */}
                <div className="kala-field full-width">
                  <label htmlFor="bespoke-idea" className="kala-label">
                    Design Idea / Inspiration / Story <span className="req">*</span>
                  </label>
                  <textarea
                    id="bespoke-idea"
                    rows={4}
                    className={`kala-textarea ${validationErrors.designInspiration ? 'has-error' : ''}`}
                    placeholder="Describe your design inspiration, preferred artwork theme, motif story, placement desires, or embroidery ideas..."
                    value={designInspiration}
                    onChange={(e) => setDesignInspiration(e.target.value)}
                    required
                  />
                  {validationErrors.designInspiration && (
                    <span className="field-error-text">{validationErrors.designInspiration}</span>
                  )}
                </div>

                {/* Additional Message (Optional) */}
                <div className="kala-field full-width">
                  <label htmlFor="bespoke-notes" className="kala-label">
                    Additional Message <span className="opt">(Optional)</span>
                  </label>
                  <textarea
                    id="bespoke-notes"
                    rows={2}
                    className="kala-textarea"
                    placeholder="Any specific delivery deadlines, event dates, or sizing notes..."
                    value={additionalMessage}
                    onChange={(e) => setAdditionalMessage(e.target.value)}
                  />
                </div>

                <div className="kala-form-footer">
                  <p className="kala-footer-policy-note">
                    🔒 Consultations require a paid fee, fully adjustable against eligible garment orders. Submitting routes your brief directly to our Atelier Concierge on WhatsApp.
                  </p>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="kala-btn-gold kala-submit-btn"
                  >
                    {isSubmitting ? 'PREPARING CONSULTATION BRIEF...' : 'PROCEED TO ATELIER CONCIERGE'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}

export default Bespoke
