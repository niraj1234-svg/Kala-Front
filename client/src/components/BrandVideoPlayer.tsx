import React, { useState, useRef, useEffect } from 'react'
import type { BrandVideoData } from '../data/brandVideos'
import '../styles/BrandVideoPlayer.css'

export interface BrandVideoPlayerProps {
  video: BrandVideoData
  className?: string
  priority?: boolean
}

export const BrandVideoPlayer: React.FC<BrandVideoPlayerProps> = ({
  video,
  className = '',
  priority = false,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [isMuted, setIsMuted] = useState<boolean>(true)
  const [progress, setProgress] = useState<number>(0)
  const [hasStarted, setHasStarted] = useState<boolean>(false)
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)
  const [showInfoModal, setShowInfoModal] = useState<boolean>(false)
  const [videoError, setVideoError] = useState<boolean>(false)

  const hasVideoSource = Boolean(video.src && !videoError)

  // Toggle Play / Pause
  const togglePlay = () => {
    if (!hasVideoSource) {
      // If no raw video file is uploaded yet, open the cinematic info preview
      setShowInfoModal(true)
      return
    }

    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause()
        setIsPlaying(false)
      } else {
        videoRef.current
          .play()
          .then(() => {
            setIsPlaying(true)
            setHasStarted(true)
          })
          .catch((err) => {
            console.warn('[BrandVideoPlayer] Play interrupted:', err)
            setVideoError(true)
            setShowInfoModal(true)
          })
      }
    }
  }

  // Toggle Mute
  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (videoRef.current) {
      const nextMute = !isMuted
      videoRef.current.muted = nextMute
      setIsMuted(nextMute)
    }
  }

  // Toggle Fullscreen
  const toggleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!containerRef.current) return

    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {
        // Fallback or ignore
      })
      setIsFullscreen(true)
    } else {
      document.exitFullscreen().catch(() => {})
      setIsFullscreen(false)
    }
  }

  // Update Progress
  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const current = videoRef.current.currentTime
      const total = videoRef.current.duration
      if (total > 0) {
        setProgress((current / total) * 100)
      }
    }
  }

  // Seek on click
  const handleScrubberClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation()
    if (!videoRef.current) return
    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const percent = Math.max(0, Math.min(1, clickX / rect.width))
    if (videoRef.current.duration) {
      videoRef.current.currentTime = percent * videoRef.current.duration
      setProgress(percent * 100)
    }
  }

  // Listen for fullscreen exit via ESC
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [])

  return (
    <div
      ref={containerRef}
      className={`kala-brand-video-card kala-card-luxury ${className} ${isFullscreen ? 'is-fullscreen' : ''} ${hasStarted ? 'has-started' : ''}`}
      aria-label={`${video.title} Video Experience`}
    >
      {/* Video Container Aspect Ratio */}
      <div className="kala-video-viewport" onClick={togglePlay}>
        {hasVideoSource ? (
          <video
            ref={videoRef}
            src={video.src}
            poster={video.poster}
            muted={isMuted}
            playsInline
            preload={priority ? 'metadata' : 'none'}
            onTimeUpdate={handleTimeUpdate}
            onEnded={() => setIsPlaying(false)}
            onError={() => setVideoError(true)}
            className="kala-video-element"
            aria-label={video.title}
          />
        ) : (
          <div className="kala-video-poster-box">
            <img
              src={video.poster}
              alt={`${video.title} Poster Visual`}
              className="kala-video-poster-img"
              loading="lazy"
            />
            <div className="kala-video-ambient-gradient" aria-hidden="true" />
          </div>
        )}

        {/* Ambient Dark Gradient Vignette for Text Readability */}
        <div className="kala-video-vignette-overlay" aria-hidden="true" />

        {/* Top Badges & Meta */}
        <div className="kala-video-top-row">
          <span className="kala-badge-royal kala-video-badge">
            <span className="kala-badge-dot">●</span>
            <span>{video.divisionBadge}</span>
          </span>
          <span className="kala-video-duration-pill">{video.durationLabel}</span>
        </div>

        {/* Center Play / Pause Indicator Button */}
        <div className="kala-video-center-controls" aria-hidden="true">
          <button
            type="button"
            className={`kala-video-play-btn ${!isPlaying ? 'kala-video-play-pulse' : 'is-playing'}`}
            aria-label={isPlaying ? 'Pause film' : 'Play film'}
            title={isPlaying ? 'Pause film' : 'Play film'}
          >
            {isPlaying ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
            ) : (
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            )}
          </button>
        </div>

        {/* Bottom Editorial Content Overlay */}
        <div className="kala-video-bottom-panel">
          <div className="kala-video-meta-text">
            <span className="kala-video-eyebrow">{video.eyebrow}</span>
            <h3 className="kala-video-title">{video.title}</h3>
            {video.subtitle && <p className="kala-video-subtitle">{video.subtitle}</p>}
          </div>

          {/* Interactive Player Controls Bar */}
          <div className="kala-video-controls-bar" onClick={(e) => e.stopPropagation()}>
            {/* Scrubber Progress Bar */}
            <div
              className="kala-video-scrubber"
              onClick={handleScrubberClick}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Video scrubber"
              tabIndex={0}
            >
              <div className="kala-video-scrubber-track">
                <div
                  className="kala-video-scrubber-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="kala-video-controls-actions">
              <button
                type="button"
                className="kala-video-ctrl-btn"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                className="kala-video-ctrl-btn"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                className="kala-video-ctrl-btn"
                onClick={() => setShowInfoModal(true)}
                aria-label="View Craftsmanship Story"
                title="Film Details"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
              </button>

              <button
                type="button"
                className="kala-video-ctrl-btn"
                onClick={toggleFullscreen}
                aria-label="Toggle Fullscreen"
                title="Fullscreen"
              >
                {isFullscreen ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Narrative Tags Strip */}
      <div className="kala-video-tags-strip">
        <span className="kala-video-tags-label">FEATURED DISCIPLINES:</span>
        <div className="kala-video-tags-list">
          {video.tags.map((tag) => (
            <span key={tag} className="kala-video-tag-pill">
              {tag}
            </span>
          ))}
        </div>
      </div>

      {/* Cinematic Film Modal / Fallback Details Drawer */}
      {showInfoModal && (
        <div
          className="kala-video-modal-backdrop"
          onClick={() => setShowInfoModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label={video.title}
        >
          <div
            className="kala-video-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="kala-video-modal-header">
              <div className="kala-video-modal-badge-row">
                <span className="kala-badge-royal">{video.divisionBadge}</span>
                <span className="kala-video-modal-duration">{video.durationLabel}</span>
              </div>
              <button
                type="button"
                className="kala-video-modal-close"
                onClick={() => setShowInfoModal(false)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            <h3 className="kala-video-modal-title">{video.title}</h3>
            {video.subtitle && <p className="kala-video-modal-subtitle">{video.subtitle}</p>}
            <p className="kala-video-modal-desc">{video.description}</p>

            {video.detailsBullets && video.detailsBullets.length > 0 && (
              <ul className="kala-video-modal-bullets">
                {video.detailsBullets.map((bullet, idx) => (
                  <li key={idx} className="kala-video-modal-bullet-item">
                    <span className="kala-bullet-diamond">◆</span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}

            {!hasVideoSource && (
              <div className="kala-video-modal-notice">
                <span className="kala-notice-icon">⚜</span>
                <div className="kala-notice-body">
                  <strong>Atelier Film Production Note:</strong>
                  <p>
                    Full 4K cinematography is currently in post-production. To connect your high-definition video master file, upload MP4/WebM media to <code>client/public/videos/</code> and update <code>client/src/data/brandVideos.ts</code>.
                  </p>
                </div>
              </div>
            )}

            <div className="kala-video-modal-actions">
              <button
                type="button"
                className="kala-btn-royal kala-modal-done-btn"
                onClick={() => setShowInfoModal(false)}
              >
                RETURN TO STORY
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default BrandVideoPlayer
