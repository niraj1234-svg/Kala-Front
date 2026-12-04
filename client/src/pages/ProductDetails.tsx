import React, { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PRODUCTS, getProductHighlights, getProductImage } from '../data/products'
import type { Product, ProductColorVariant } from '../data/products'
import { fetchProductById } from '../services/productApi'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import { useAuth } from '../context/AuthContext'
import ProductReviewsSection from '../components/reviews/ProductReviewsSection'
import SimilarProducts from '../components/SimilarProducts'
import SizeGuideModal from '../components/SizeGuideModal'
import '../styles/ProductDetails.css'

const AVAILABLE_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']

// Centralized Text Size Configuration (16px to 72px)
const TEXT_SIZE_CONFIG = {
  min: 16,
  max: 72,
  default: 32,
  step: 2,
}

// Safe printable area boundary percentages on the product image preview
const SAFE_BOUNDS = {
  front: { minX: 30, maxX: 70, minY: 35, maxY: 68 },
  back: { minX: 28, maxX: 72, minY: 28, maxY: 65 },
}

// Craftsmanship specifications helper strictly distinguishing screen print from embroidery
interface CraftDetails {
  technique: string
  techniqueBadge: string
  description: string
  fabric: string
  fit: string
  shipping: string
  isEmbroidered: boolean
}

function getProductCraftDetails(product: Product): CraftDetails {
  const isBihariStory = product.id === 'kala-bihari-story-premium-t-shirt'

  if (isBihariStory) {
    return {
      technique: 'High-Density Screen Printing (Non-Embroidered)',
      techniqueBadge: 'SCREEN PRINTED',
      description:
        'The signature KALA narrative tee celebrating cultural pride and contemporary Hindi typography. Features authentic high-density screen-printed graphics on the front chest and back narrative panel using eco-conscious water-based plastisol inks. Retains crisp contrast and texture wash after wash. Strictly non-embroidered authentic screen print.',
      fabric:
        '220 GSM 100% Super-Combed Cotton. Single-jersey weave, bio-washed and pre-shrunk for an enduring soft hand feel and superior dimensional stability.',
      fit:
        'Relaxed contemporary Indian streetwear silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    }
  }

  const yugaCrafts: Record<string, CraftDetails> = {
    'rani-ki-vav': {
      technique: 'High-Definition DTG Heritage Print',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        'Inspired by the 11th-century stepwell of Rani Ki Vav in Patan, Gujarat. A UNESCO World Heritage masterpiece of Maru-Gurjara architecture featuring over 500 principal sculptures, intricately translated into contemporary heavyweight streetwear.',
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
    'kathakali': {
      technique: 'High-Definition DTG Paccha Facial Art',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        "Inspired by Kerala's legendary 17th-century Kathakali classical dance theatre. Featuring dramatic Paccha facial makeup and towering Kiritam headdress, transforming centuries of sacred temple storytelling into expressive modern streetwear.",
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
    'ellora-caves': {
      technique: 'High-Definition Monolithic Rock-Art DTG Print',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        'Inspired by the monumental rock-cut cave temples of Ellora in Maharashtra, where architecture, spiritual harmony, and craftsmanship unite in solid stone. Translates ancient monolithic relief artistry into contemporary graphic streetwear.',
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
    'theyyam': {
      technique: 'High-Definition Ritual Face-Art DTG Print',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        "Inspired by Theyyam, one of India's oldest living ritual dance performances from North Malabar, Kerala. Embodying divine mythological energy, sacred masks, and intense crimson ceremonial makeup in a dramatic streetwear silhouette.",
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
    'konark-sun-temple': {
      technique: 'High-Definition Sun Chariot & Celestial Wheel DTG Print',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        'Inspired by the 13th-century Sun Temple of Konark in Odisha, a UNESCO World Heritage marvel. Featuring the monumental stone chariot wheels of Surya and ancient astronomical geometry, translated into contemporary heavyweight streetwear.',
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
    'yakshagana': {
      technique: 'High-Definition Regal Kireetam & Temple Folk Face Art',
      techniqueBadge: 'HERITAGE PRINT',
      description:
        'Inspired by Yakshagana, the legendary 16th-century classical folk theatre of coastal Karnataka. Featuring the iconic regal Kireetam crown, expressive sacred facial makeup, and mythological valor in a dramatic oversized streetwear silhouette.',
      fabric:
        '240 GSM Heavyweight 100% Super Combed Cotton. Bio-washed, pre-shrunk, Lycra-ribbed crew neck for superior dimensional stability.',
      fit:
        'Contemporary Oversized Silhouette with dropped shoulders and structured drape. Unisex fit.',
      shipping:
        'Courier delivery across India. Shipping details and estimated timelines calculated at checkout.',
      isEmbroidered: false,
    },
  }

  if (yugaCrafts[product.id]) {
    return yugaCrafts[product.id]
  }

  const isEmbroidered = Boolean(
    (product as any).isEmbroidered ||
    product.id.includes('embroider') ||
    product.category?.toLowerCase() === 'embroidered'
  )

  return {
    technique: isEmbroidered ? 'Artisanal Embroidery' : 'High-Definition Textile Print',
    techniqueBadge: isEmbroidered ? 'EMBROIDERED' : 'PRINTED',
    description:
      product.description ||
      'Crafted with premium textile construction, reinforced seams, and meticulous detailing engineered for everyday luxury.',
    fabric: '220–280 GSM Heavyweight Combed Cotton. Bio-washed, pre-shrunk, breathable weave.',
    fit: 'Modern tailored relaxed fit with reinforced collar and ribbed cuffs.',
    shipping: 'Courier delivery across India. Shipping details calculated at checkout.',
    isEmbroidered,
  }
}

interface ProductDetailsViewProps {
  product: Product
  initialColorParam: string | null
}

/**
 * Pure presentation & interaction component for a loaded product.
 * Guaranteed to execute ALL hooks unconditionally in the exact same order on every render.
 */
const ProductDetailsView: React.FC<ProductDetailsViewProps> = ({
  product,
  initialColorParam,
}) => {
  const navigate = useNavigate()
  const { addMultipleToCart } = useCart()
  const { isInWishlist, toggleWishlist } = useWishlist()
  const { isAuthenticated } = useAuth()

  // Front & Back Custom Text State
  const [customFrontText, setCustomFrontText] = useState<string>('')
  const [customBackText, setCustomBackText] = useState<string>('')
  const [frontPosition, setFrontPosition] = useState<{ x: number; y: number }>({ x: 50, y: 52 })
  const [backPosition, setBackPosition] = useState<{ x: number; y: number }>({ x: 50, y: 44 })
  const [frontFontSize, setFrontFontSize] = useState<number>(TEXT_SIZE_CONFIG.default)
  const [backFontSize, setBackFontSize] = useState<number>(TEXT_SIZE_CONFIG.default)
  const [frontRotation, setFrontRotation] = useState<number>(0)
  const [backRotation, setBackRotation] = useState<number>(0)
  const [isTextSelected, setIsTextSelected] = useState<boolean>(true)
  const [activeTransformMode, setActiveTransformMode] = useState<'move' | 'resize' | 'rotate' | null>(null)

  // Direct manipulation drag / resize / rotate refs
  const dragStartRef = useRef<{ clientX: number; clientY: number; startX: number; startY: number } | null>(null)
  const resizeStartRef = useRef<{ clientX: number; clientY: number; startFontSize: number } | null>(null)
  const rotateCenterRef = useRef<{ centerX: number; centerY: number } | null>(null)
  const previewCardRef = useRef<HTMLDivElement>(null)
  const textElementRef = useRef<HTMLDivElement>(null)
  const textInputRef = useRef<HTMLInputElement>(null)

  // Variant & Active Image State
  const [selectedVariant, setSelectedVariant] = useState<ProductColorVariant | null>(() => {
    if (!product.variants || product.variants.length === 0) return null
    if (initialColorParam) {
      const match = product.variants.find(
        (v) => v.colorName.toLowerCase() === initialColorParam.toLowerCase()
      )
      if (match) return match
    }
    return product.variants[0]
  })

  const [activeImage, setActiveImage] = useState<string>(() => {
    if (product.variants && product.variants.length > 0) {
      if (initialColorParam) {
        const match = product.variants.find(
          (v) => v.colorName.toLowerCase() === initialColorParam.toLowerCase()
        )
        if (match) return match.image
      }
      return product.variants[0].image
    }
    return product.image || ''
  })

  const productSizes =
    product.sizes && Array.isArray(product.sizes) && product.sizes.length > 0
      ? product.sizes
      : AVAILABLE_SIZES

  // Preferred initial size determination
  const defaultSize = productSizes.includes('M') ? 'M' : productSizes[0]

  const [selectedPrimarySize, setSelectedPrimarySize] = useState<string>(defaultSize)
  const [primaryQty, setPrimaryQty] = useState<number>(1)

  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>(() => {
    const q: Record<string, number> = {}
    productSizes.forEach((sz) => {
      q[sz] = sz === defaultSize ? 1 : 0
    })
    return q
  })

  const [sizeInputs, setSizeInputs] = useState<Record<string, string>>(() => {
    const inp: Record<string, string> = {}
    productSizes.forEach((sz) => {
      inp[sz] = sz === defaultSize ? '1' : '0'
    })
    return inp
  })

  const [isMultiSizeOpen, setIsMultiSizeOpen] = useState<boolean>(false)
  const [sizeError, setSizeError] = useState<string>('')
  const [addedNotification, setAddedNotification] = useState<boolean>(false)
  const [shareFeedback, setShareFeedback] = useState<string>('')
  const [isSizeChartOpen, setIsSizeChartOpen] = useState<boolean>(false)
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false)
  const [openAccordion, setOpenAccordion] = useState<string | null>('narrative')

  // Slider animation and touch tracking
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null)
  const touchStartRef = useRef<number | null>(null)
  const mouseStartRef = useRef<number | null>(null)

  // Sync activeImage whenever selectedVariant changes
  useEffect(() => {
    if (selectedVariant) {
      setActiveImage(selectedVariant.image)
    } else if (product && !activeImage) {
      setActiveImage(product.image)
    }
  }, [product, selectedVariant, activeImage])

  // ESC key listener for Lightbox
  useEffect(() => {
    if (!isLightboxOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLightboxOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isLightboxOpen])

  const supportsCustomText = Boolean(
    product.customPrintTextEnabled === true ||
    product.id === 'kala-bihari-story-premium-t-shirt'
  )

  const hasFrontText = customFrontText.trim().length > 0
  const hasBackText = customBackText.trim().length > 0
  const hasCustomText = Boolean(supportsCustomText && (hasFrontText || hasBackText))
  const customizationFee = hasCustomText ? 25 : 0
  const displayPrice = product.price + customizationFee

  const galleryImages: string[] = (() => {
    if (product.images && product.images.length > 0) {
      return product.images
    }
    const list: string[] = []
    if (product.id === 'kala-bihari-story-premium-t-shirt') {
      list.push(product.image, getProductImage('kala-bihari-story-back.png'))
    } else if (product.id === 'ai-data-science-polo-t-shirt') {
      list.push(getProductImage('ai-data-science-polo-front.png'), getProductImage('ai-data-science-polo-back.png'))
    } else if (product.id.startsWith('kala-') && product.id.endsWith('-set')) {
      list.push(product.image, getProductImage(`${product.id}-back.png`))
    } else {
      list.push(product.image)
    }

    if (product.variants && product.variants.length > 0) {
      product.variants.forEach((v) => {
        if (v.image && !list.some((existing) => existing === v.image || existing.endsWith(v.image) || v.image.endsWith(existing))) {
          list.push(v.image)
        }
      })
    }

    return list.filter(Boolean)
  })()

  const highlights = getProductHighlights(product)
  const isWishlisted = isInWishlist(product.id)
  const craftDetails = getProductCraftDetails(product)

  const currentImgIndex = Math.max(
    0,
    galleryImages.findIndex(
      (img) =>
        img === (activeImage || product.image) ||
        (Boolean(img) && Boolean(activeImage) && (img.endsWith(activeImage) || activeImage.endsWith(img)))
    )
  )
  const safeImgIndex = currentImgIndex >= 0 ? currentImgIndex : 0

  const goToSlide = (newIndex: number, direction: 'left' | 'right') => {
    if (newIndex === safeImgIndex || !galleryImages[newIndex]) return
    setSlideDirection(direction)
    setActiveImage(galleryImages[newIndex])
    setTimeout(() => setSlideDirection(null), 320)
  }

  const handleNextSlide = () => {
    if (galleryImages.length <= 1) return
    const nextIdx = (safeImgIndex + 1) % galleryImages.length
    goToSlide(nextIdx, 'left')
  }

  const handlePrevSlide = () => {
    if (galleryImages.length <= 1) return
    const prevIdx = (safeImgIndex - 1 + galleryImages.length) % galleryImages.length
    goToSlide(prevIdx, 'right')
  }

  const handleCardTouchStart = (e: React.TouchEvent) => {
    if (activeTransformMode || isTextSelected) return
    touchStartRef.current = e.touches[0].clientX
  }

  const handleCardTouchEnd = (e: React.TouchEvent) => {
    if (activeTransformMode || isTextSelected || touchStartRef.current === null) return
    const deltaX = touchStartRef.current - e.changedTouches[0].clientX
    if (Math.abs(deltaX) > 40) {
      if (deltaX > 0) {
        handleNextSlide()
      } else {
        handlePrevSlide()
      }
    }
    touchStartRef.current = null
  }

  const handleCardMouseDown = (e: React.MouseEvent) => {
    if (activeTransformMode || isTextSelected) return
    mouseStartRef.current = e.clientX
  }

  const handleCardMouseUp = (e: React.MouseEvent) => {
    if (activeTransformMode || isTextSelected || mouseStartRef.current === null) return
    const deltaX = mouseStartRef.current - e.clientX
    if (Math.abs(deltaX) > 45) {
      if (deltaX > 0) {
        handleNextSlide()
      } else {
        handlePrevSlide()
      }
    }
    mouseStartRef.current = null
  }

  // Detect whether current view is Front or Back
  const activeImageStr = (activeImage || product.image).toLowerCase()
  const isBackView = activeImageStr.includes('back') || safeImgIndex === 1
  const currentViewKey = isBackView ? 'back' : 'front'

  // Text, position, font size, and rotation to display on the active view
  const currentTextToDisplay = isBackView ? customBackText : customFrontText
  const currentPosition = isBackView ? backPosition : frontPosition
  const currentFontSize = isBackView ? backFontSize : frontFontSize
  const currentRotation = isBackView ? backRotation : frontRotation

  // Pointer Down on Move Handle (✥)
  const handleMovePointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsTextSelected(true)
    setActiveTransformMode('move')
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: currentPosition.x,
      startY: currentPosition.y,
    }
    if (textElementRef.current) {
      try {
        textElementRef.current.setPointerCapture(e.pointerId)
      } catch {
        // fallback
      }
    }
  }

  // Pointer Down on Box container
  const handleBoxPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement
    if (target.closest('.kala-text-handle')) return
    if (target.tagName === 'INPUT') {
      setIsTextSelected(true)
      return
    }

    e.preventDefault()
    e.stopPropagation()
    setIsTextSelected(true)
    setActiveTransformMode('move')
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: currentPosition.x,
      startY: currentPosition.y,
    }
    if (textElementRef.current) {
      try {
        textElementRef.current.setPointerCapture(e.pointerId)
      } catch {
        // fallback
      }
    }
  }

  // Pointer Down on Resize Handle (↘)
  const handleResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsTextSelected(true)
    setActiveTransformMode('resize')
    resizeStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startFontSize: currentFontSize,
    }
    if (textElementRef.current) {
      try {
        textElementRef.current.setPointerCapture(e.pointerId)
      } catch {
        // fallback
      }
    }
  }

  // Pointer Down on Rotate Handle (↻)
  const handleRotatePointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsTextSelected(true)
    setActiveTransformMode('rotate')

    if (textElementRef.current) {
      const rect = textElementRef.current.getBoundingClientRect()
      rotateCenterRef.current = {
        centerX: rect.left + rect.width / 2,
        centerY: rect.top + rect.height / 2,
      }
      try {
        textElementRef.current.setPointerCapture(e.pointerId)
      } catch {
        // fallback
      }
    }
  }

  // Unified Pointer Move
  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activeTransformMode) return
    e.preventDefault()

    if (activeTransformMode === 'move') {
      if (!dragStartRef.current || !previewCardRef.current) return
      const rect = previewCardRef.current.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const deltaXPercent = ((e.clientX - dragStartRef.current.clientX) / rect.width) * 100
      const deltaYPercent = ((e.clientY - dragStartRef.current.clientY) / rect.height) * 100

      const bounds = SAFE_BOUNDS[currentViewKey]
      const targetX = dragStartRef.current.startX + deltaXPercent
      const targetY = dragStartRef.current.startY + deltaYPercent

      const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, +targetX.toFixed(1)))
      const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, +targetY.toFixed(1)))

      if (isBackView) {
        setBackPosition({ x: clampedX, y: clampedY })
      } else {
        setFrontPosition({ x: clampedX, y: clampedY })
      }
    } else if (activeTransformMode === 'resize') {
      if (!resizeStartRef.current) return
      const deltaX = e.clientX - resizeStartRef.current.clientX
      const deltaY = e.clientY - resizeStartRef.current.clientY
      const sizeDelta = Math.round((deltaX + deltaY) * 0.28)
      const newSize = Math.max(16, Math.min(54, resizeStartRef.current.startFontSize + sizeDelta))

      if (isBackView) {
        setBackFontSize(newSize)
      } else {
        setFrontFontSize(newSize)
      }
    } else if (activeTransformMode === 'rotate') {
      if (!rotateCenterRef.current) return
      const { centerX, centerY } = rotateCenterRef.current
      const rad = Math.atan2(e.clientY - centerY, e.clientX - centerX)
      let deg = Math.round((rad * 180) / Math.PI) + 90
      if (deg > 180) deg -= 360
      if (deg < -180) deg += 360

      if (Math.abs(deg) <= 4) deg = 0
      else if (Math.abs(deg - 90) <= 4) deg = 90
      else if (Math.abs(deg + 90) <= 4) deg = -90
      else if (Math.abs(deg - 180) <= 4 || Math.abs(deg + 180) <= 4) deg = 180

      if (isBackView) {
        setBackRotation(deg)
      } else {
        setFrontRotation(deg)
      }
    }
  }

  // Unified Pointer Up
  const handlePointerUp = (e: React.PointerEvent) => {
    if (activeTransformMode) {
      setActiveTransformMode(null)
      dragStartRef.current = null
      resizeStartRef.current = null
      rotateCenterRef.current = null
      try {
        ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
      } catch {
        // fallback
      }
      if (textElementRef.current) {
        try {
          textElementRef.current.releasePointerCapture(e.pointerId)
        } catch {
          // fallback
        }
      }
    }
  }

  // Total Quantity across all sizes & total price
  const totalQuantity = productSizes.reduce(
    (sum, size) => sum + (sizeQuantities[size] || 0),
    0
  )
  const totalPrice = totalQuantity * displayPrice

  // Primary size selection handler
  const handleSelectPrimarySize = (size: string) => {
    setSelectedPrimarySize(size)
    if (!isMultiSizeOpen) {
      const nextQty: Record<string, number> = {}
      productSizes.forEach((sz) => {
        nextQty[sz] = sz === size ? primaryQty : 0
      })
      setSizeQuantities(nextQty)
      const nextInputs: Record<string, string> = {}
      productSizes.forEach((sz) => {
        nextInputs[sz] = sz === size ? String(primaryQty) : '0'
      })
      setSizeInputs(nextInputs)
    }
    if (sizeError) setSizeError('')
  }

  const handleIncreasePrimaryQty = () => {
    const nextVal = primaryQty + 1
    setPrimaryQty(nextVal)
    if (!isMultiSizeOpen) {
      setSizeQuantities((prev) => ({ ...prev, [selectedPrimarySize]: nextVal }))
      setSizeInputs((prev) => ({ ...prev, [selectedPrimarySize]: String(nextVal) }))
    }
  }

  const handleDecreasePrimaryQty = () => {
    if (primaryQty <= 1) return
    const nextVal = primaryQty - 1
    setPrimaryQty(nextVal)
    if (!isMultiSizeOpen) {
      setSizeQuantities((prev) => ({ ...prev, [selectedPrimarySize]: nextVal }))
      setSizeInputs((prev) => ({ ...prev, [selectedPrimarySize]: String(nextVal) }))
    }
  }

  const handleIncreaseSizeQty = (size: string) => {
    setSizeQuantities((prev) => {
      const current = prev[size] || 0
      const next = current + 1
      setSizeInputs((inputs) => ({ ...inputs, [size]: String(next) }))
      return { ...prev, [size]: next }
    })
    if (sizeError) setSizeError('')
  }

  const handleDecreaseSizeQty = (size: string) => {
    setSizeQuantities((prev) => {
      const current = prev[size] || 0
      const next = Math.max(0, current - 1)
      setSizeInputs((inputs) => ({ ...inputs, [size]: String(next) }))
      return { ...prev, [size]: next }
    })
  }

  const handleSizeInputChange = (size: string, rawVal: string) => {
    const digitsOnly = rawVal.replace(/\D/g, '')
    setSizeInputs((prev) => ({ ...prev, [size]: digitsOnly }))
    if (digitsOnly !== '') {
      const parsed = parseInt(digitsOnly, 10)
      setSizeQuantities((prev) => ({ ...prev, [size]: parsed }))
      if (sizeError) setSizeError('')
    } else {
      setSizeQuantities((prev) => ({ ...prev, [size]: 0 }))
    }
  }

  const handleSizeInputBlur = (size: string) => {
    const rawVal = sizeInputs[size]
    if (!rawVal || isNaN(parseInt(rawVal, 10))) {
      const fallback = sizeQuantities[size] || 0
      setSizeInputs((prev) => ({ ...prev, [size]: String(fallback) }))
    } else {
      const parsed = parseInt(rawVal, 10)
      setSizeQuantities((prev) => ({ ...prev, [size]: parsed }))
      setSizeInputs((prev) => ({ ...prev, [size]: String(parsed) }))
    }
  }

  // Build customization payload with normalized coordinates and font sizes
  const buildCustomizationPayload = () => {
    if (!hasCustomText) return undefined
    return {
      frontText: customFrontText.trim().slice(0, 50) || undefined,
      backText: customBackText.trim().slice(0, 50) || undefined,
      frontPosition: hasFrontText ? frontPosition : undefined,
      backPosition: hasBackText ? backPosition : undefined,
      frontFontSize: hasFrontText ? frontFontSize : undefined,
      backFontSize: hasBackText ? backFontSize : undefined,
      frontRotation: hasFrontText ? frontRotation : undefined,
      backRotation: hasBackText ? backRotation : undefined,
      customText: {
        front: {
          text: customFrontText.trim(),
          x: +(frontPosition.x / 100).toFixed(3),
          y: +(frontPosition.y / 100).toFixed(3),
          fontSize: frontFontSize,
          rotation: frontRotation,
        },
        back: {
          text: customBackText.trim(),
          x: +(backPosition.x / 100).toFixed(3),
          y: +(backPosition.y / 100).toFixed(3),
          fontSize: backFontSize,
          rotation: backRotation,
        },
      },
      price: customizationFee,
      apparelType: 'tshirt',
      color: selectedVariant?.colorName || 'Standard',
      position: hasFrontText && hasBackText ? 'front & back' : hasFrontText ? 'front' : 'back',
    }
  }

  // Handle Buy Now
  const handleBuyNow = () => {
    const selectedEntries = productSizes.map((size) => ({
      size,
      quantity: sizeQuantities[size] || 0,
    })).filter((entry) => entry.quantity > 0)

    if (selectedEntries.length === 0) {
      setSizeError('Please select quantity for at least one size')
      return
    }

    setSizeError('')
    const cartProduct = {
      ...product,
      color:
        selectedVariant?.colorName ||
        selectedVariant?.color ||
        (product.colors && product.colors.length > 0 ? product.colors[0] : undefined),
      image: selectedVariant?.image || activeImage || product.image,
    }
    const customizationData = buildCustomizationPayload()

    const itemsToAdd = selectedEntries.map((entry) => ({
      product: cartProduct,
      size: entry.size,
      quantity: entry.quantity,
      customization: customizationData as any,
    }))

    addMultipleToCart(itemsToAdd)

    if (!isAuthenticated) {
      navigate('/account?redirect=/checkout&message=Please%20log%20in%20or%20create%20an%20account%20to%20continue%20with%20your%20purchase.')
      return
    }

    navigate('/checkout')
  }

  // Handle Add to Cart
  const handleAddToCart = () => {
    const selectedEntries = productSizes.map((size) => ({
      size,
      quantity: sizeQuantities[size] || 0,
    })).filter((entry) => entry.quantity > 0)

    if (selectedEntries.length === 0) {
      setSizeError('Please select quantity for at least one size')
      return
    }

    setSizeError('')
    const cartProduct = {
      ...product,
      color:
        selectedVariant?.colorName ||
        selectedVariant?.color ||
        (product.colors && product.colors.length > 0 ? product.colors[0] : undefined),
      image: selectedVariant?.image || activeImage || product.image,
    }
    const customizationData = buildCustomizationPayload()

    const itemsToAdd = selectedEntries.map((entry) => ({
      product: cartProduct,
      size: entry.size,
      quantity: entry.quantity,
      customization: customizationData as any,
    }))

    addMultipleToCart(itemsToAdd)
    setAddedNotification(true)

    setTimeout(() => {
      setAddedNotification(false)
    }, 3500)
  }

  const handleColorSelect = (variant: ProductColorVariant) => {
    setSelectedVariant(variant)
    setActiveImage(variant.image)
  }

  // Handle Share action
  const handleShare = async () => {
    const shareData = {
      title: product.name,
      text: `${product.name} — KALA`,
      url: window.location.href,
    }

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData)
        return
      } catch {
        // Fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(window.location.href)
      setShareFeedback('Link Copied!')
      setTimeout(() => setShareFeedback(''), 2500)
    } catch {
      setShareFeedback('Link Copied!')
      setTimeout(() => setShareFeedback(''), 2500)
    }
  }

  const toggleAccordion = (key: string) => {
    setOpenAccordion((prev) => (prev === key ? null : key))
  }

  // Gracefully hide Related Products while Atelier catalog is in development
  const SHOW_RELATED_PRODUCTS = false

  return (
    <main className="kala-pdp-page" id="main-content">
      {/* ====================================================================
          SECTION A: BREADCRUMB NAVIGATION
          ==================================================================== */}
      <nav className="kala-pdp-breadcrumb" aria-label="Breadcrumb navigation">
        <div className="kala-pdp-breadcrumb-container">
          <ol className="kala-pdp-breadcrumb-list">
            <li className="kala-pdp-breadcrumb-item">
              <Link to="/" className="kala-pdp-breadcrumb-link">HOME</Link>
            </li>
            <li className="kala-pdp-breadcrumb-sep" aria-hidden="true">/</li>
            <li className="kala-pdp-breadcrumb-item">
              <Link to="/shop" className="kala-pdp-breadcrumb-link">SHOP</Link>
            </li>
            <li className="kala-pdp-breadcrumb-sep" aria-hidden="true">/</li>
            <li className="kala-pdp-breadcrumb-item current" aria-current="page">
              <span className="kala-pdp-breadcrumb-current">{product.name}</span>
            </li>
          </ol>
        </div>
      </nav>

      {/* Decorative Gold Hairline */}
      <div className="kala-divider-gold">
        <span className="kala-divider-diamond">◆</span>
      </div>

      {/* ====================================================================
          MAIN TWO-COLUMN PRODUCT WORKSPACE (Sections B through F)
          ==================================================================== */}
      <div className="kala-pdp-container">
        <div className="kala-pdp-grid">
          {/* ==================================================================
              SECTION B: PRODUCT GALLERY (Left Column)
              ================================================================== */}
          <div className="kala-pdp-gallery-col">
            {/* View Angle Switcher (Front / Back) */}
            {galleryImages.length > 1 && (
              <div className="kala-pdp-view-toggle" role="tablist" aria-label="Product view angle">
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isBackView}
                  className={`kala-pdp-view-btn ${!isBackView ? 'active' : ''}`}
                  onClick={() => goToSlide(0, 'right')}
                >
                  <span>FRONT PERSPECTIVE</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isBackView}
                  className={`kala-pdp-view-btn ${isBackView ? 'active' : ''}`}
                  onClick={() => goToSlide(1, 'left')}
                >
                  <span>BACK PERSPECTIVE</span>
                </button>
              </div>
            )}

            {/* Main Product Image Stage */}
            <div
              className="kala-pdp-main-frame kala-arch-frame"
              ref={previewCardRef}
              onTouchStart={handleCardTouchStart}
              onTouchEnd={handleCardTouchEnd}
              onMouseDown={handleCardMouseDown}
              onMouseUp={handleCardMouseUp}
              onClick={(e) => {
                const target = e.target as HTMLElement
                if (!target.closest('.kala-live-text-overlay')) {
                  setIsTextSelected(false)
                }
              }}
            >
              {/* Enlarge / Zoom Trigger Button */}
              <button
                type="button"
                className="kala-pdp-zoom-btn"
                onClick={() => setIsLightboxOpen(true)}
                aria-label="Enlarge product image"
                title="Click to view enlarged image"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  <line x1="11" y1="8" x2="11" y2="14" />
                  <line x1="8" y1="11" x2="14" y2="11" />
                </svg>
                <span>ENLARGE</span>
              </button>

              {/* Prev / Next Slide Arrows */}
              {galleryImages.length > 1 && (
                <>
                  <button
                    type="button"
                    className="kala-pdp-nav-arrow prev"
                    onClick={handlePrevSlide}
                    aria-label="Previous product image"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="kala-pdp-nav-arrow next"
                    onClick={handleNextSlide}
                    aria-label="Next product image"
                  >
                    ›
                  </button>
                </>
              )}

              {/* Active Image with Slide Track */}
              <div className={`kala-pdp-slider-track ${slideDirection ? `slide-${slideDirection}` : ''}`}>
                <img
                  src={activeImage || product.image}
                  alt={`${product.name} — ${isBackView ? 'Back Perspective' : 'Front Perspective'}`}
                  className="kala-pdp-main-img"
                  loading="eager"
                  draggable={false}
                />
              </div>

              {/* Safe Printable Boundary Box */}
              {supportsCustomText && (
                <div
                  className="kala-details-safe-boundary"
                  style={{
                    left: `${SAFE_BOUNDS[currentViewKey].minX}%`,
                    top: `${SAFE_BOUNDS[currentViewKey].minY}%`,
                    width: `${SAFE_BOUNDS[currentViewKey].maxX - SAFE_BOUNDS[currentViewKey].minX}%`,
                    height: `${SAFE_BOUNDS[currentViewKey].maxY - SAFE_BOUNDS[currentViewKey].minY}%`,
                  }}
                  aria-hidden="true"
                />
              )}

              {/* Live Interactive Custom Text Overlay */}
              {supportsCustomText && (
                <div
                  ref={textElementRef}
                  className={`kala-live-text-overlay ${isTextSelected ? 'selected' : ''} ${
                    activeTransformMode ? `transforming-${activeTransformMode}` : ''
                  }`}
                  style={{
                    left: `${currentPosition.x}%`,
                    top: `${currentPosition.y}%`,
                    transform: `translate(-50%, -50%) rotate(${currentRotation}deg)`,
                  }}
                  onPointerDown={handleBoxPointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsTextSelected(true)
                    if ((e.target as HTMLElement).tagName !== 'INPUT' && !(e.target as HTMLElement).closest('.kala-text-handle')) {
                      textInputRef.current?.focus()
                    }
                  }}
                  role="region"
                  aria-label={`Custom text overlay on ${currentViewKey}`}
                  tabIndex={0}
                >
                  <div className="kala-live-text-box">
                    <span
                      className="kala-live-text-mirror"
                      style={{ fontSize: `${currentFontSize}px` }}
                      aria-hidden="true"
                    >
                      {currentTextToDisplay || 'TYPE YOUR TEXT'}
                    </span>

                    <input
                      ref={textInputRef}
                      type="text"
                      className="kala-live-text-input"
                      value={currentTextToDisplay}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase().slice(0, 30)
                        if (isBackView) {
                          setCustomBackText(val)
                        } else {
                          setCustomFrontText(val)
                        }
                        setIsTextSelected(true)
                      }}
                      placeholder="TYPE YOUR TEXT"
                      maxLength={30}
                      autoCapitalize="characters"
                      spellCheck={false}
                      autoComplete="off"
                      style={{ fontSize: `${currentFontSize}px` }}
                      onFocus={() => setIsTextSelected(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          (e.target as HTMLInputElement).blur()
                        }
                      }}
                    />

                    {isTextSelected && (
                      <>
                        <div className="kala-text-rotate-stem" aria-hidden="true" />
                        <div
                          className="kala-text-handle kala-text-handle-rotate"
                          onPointerDown={handleRotatePointerDown}
                          title="Drag to rotate text"
                          aria-label="Drag to rotate text"
                          role="button"
                          tabIndex={0}
                        >
                          <span className="kala-handle-icon" aria-hidden="true">↻</span>
                        </div>

                        <button
                          type="button"
                          className="kala-text-handle kala-text-handle-delete"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (isBackView) setCustomBackText('')
                            else setCustomFrontText('')
                            if (textInputRef.current) {
                              textInputRef.current.focus()
                            }
                          }}
                          title="Clear custom text"
                          aria-label="Clear custom text"
                        >
                          ×
                        </button>

                        <div
                          className="kala-text-handle kala-text-handle-resize"
                          onPointerDown={handleResizePointerDown}
                          title="Drag to resize text"
                          aria-label="Drag to resize text"
                          role="button"
                          tabIndex={0}
                        >
                          <span className="kala-handle-icon" aria-hidden="true">↘</span>
                        </div>

                        <div
                          className="kala-text-handle kala-text-handle-move"
                          onPointerDown={handleMovePointerDown}
                          title="Drag to reposition text"
                          aria-label="Drag to reposition text"
                          role="button"
                          tabIndex={0}
                        >
                          <span className="kala-handle-icon" aria-hidden="true">✥</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Thumbnail Navigation Bar */}
            {galleryImages.length > 1 && (
              <div className="kala-pdp-thumbnails" role="tablist" aria-label="Product thumbnails gallery">
                {galleryImages.map((thumbSrc, idx) => {
                  const isThumbActive = idx === safeImgIndex
                  const isBack =
                    thumbSrc.toLowerCase().includes('back') ||
                    (idx === 1 && (product.id.includes('story') || product.id.includes('polo') || product.id.includes('-set')))
                  const thumbTag = isBack ? 'Back' : idx === 0 ? 'Front' : `View ${idx + 1}`

                  return (
                    <button
                      key={`${thumbSrc}-${idx}`}
                      type="button"
                      role="tab"
                      aria-selected={isThumbActive}
                      aria-label={`Switch to ${thumbTag} perspective`}
                      className={`kala-pdp-thumb-card ${isThumbActive ? 'active' : ''}`}
                      onClick={() => goToSlide(idx, idx > safeImgIndex ? 'left' : 'right')}
                    >
                      <img
                        src={thumbSrc}
                        alt=""
                        className="kala-pdp-thumb-img"
                        loading="lazy"
                        draggable={false}
                      />
                      <span className="kala-pdp-thumb-badge">{thumbTag}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* ==================================================================
              RIGHT COLUMN: SECTIONS C, D, E & F
              ================================================================== */}
          <div className="kala-pdp-info-col">
            {/* ================================================================
                SECTION C: PRODUCT INFORMATION
                ================================================================ */}
            <div className="kala-pdp-header">
              <div className="kala-pdp-badges-row">
                <span className="kala-badge-gold">
                  <span className="kala-badge-diamond" aria-hidden="true">◆</span>
                  <span>{product.id === 'kala-bihari-story-premium-t-shirt' ? 'SIGNATURE EDITION' : 'KALA ATELIER'}</span>
                  <span className="kala-badge-diamond" aria-hidden="true">◆</span>
                </span>
                <span className="kala-pdp-craft-pill">{craftDetails.techniqueBadge}</span>
                {product.category && (
                  <span className="kala-pdp-category-pill">{product.category.toUpperCase()}</span>
                )}
              </div>

              {/* Vendor / Brand Badge if applicable */}
              {((product as any).shopName || (product as any).brand || (product as any).shopSlug) && (
                <div className="kala-pdp-vendor-row">
                  <span className="kala-pdp-vendor-label">Sold &amp; Shipped by:</span>
                  <Link
                    to={(product as any).shopSlug ? `/shop/${(product as any).shopSlug}` : `/`}
                    className="kala-pdp-vendor-link"
                  >
                    <span>{(product as any).shopName || (product as any).brand || 'KALA Verified Partner'}</span>
                    <span className="kala-pdp-vendor-check" title="Verified Merchant">✓</span>
                  </Link>
                </div>
              )}

              {/* Product Title */}
              <h1 className="kala-pdp-title">{product.name}</h1>

              {/* Price Framing & Shipping Information */}
              <div className="kala-pdp-price-card">
                <div className="kala-pdp-price-row">
                  <span className="kala-pdp-currency">₹</span>
                  <span className="kala-pdp-amount">{displayPrice.toLocaleString('en-IN')}</span>
                  {hasCustomText && (
                    <span className="kala-pdp-custom-fee-breakdown">
                      (₹{product.price} base + ₹{customizationFee} custom text)
                    </span>
                  )}
                  {totalQuantity > 1 && (
                    <span className="kala-pdp-bulk-total">
                      Total: <strong>₹{totalPrice.toLocaleString('en-IN')}</strong> ({totalQuantity} pcs)
                    </span>
                  )}
                </div>
                <p className="kala-pdp-shipping-note">
                  Inclusive of all taxes · Delivery available across India · Calculated at checkout
                </p>
              </div>

              {/* Stock Status Indicator */}
              <div className="kala-pdp-stock-banner">
                <div className={`kala-pdp-stock-status ${product.available ? 'in-stock' : 'out-of-stock'}`}>
                  <span className="kala-stock-dot" aria-hidden="true">●</span>
                  <span>
                    {product.available
                      ? 'In Stock'
                      : 'Currently Out of Stock'}
                  </span>
                </div>
              </div>

              {/* Brief Editorial Narrative */}
              <div className="kala-pdp-summary-text">
                <p>{product.description}</p>
              </div>
            </div>

            {/* Custom Text Personalization Module (if supported) */}
            {supportsCustomText && (
              <div className="kala-pdp-customization-module">
                <div className="kala-pdp-custom-header">
                  <div className="kala-pdp-custom-title-row">
                    <span className="kala-section-eyebrow">CUSTOM PRINTING STUDIO</span>
                    <span className="kala-badge-gold">+₹25 CUSTOM TEXT</span>
                  </div>
                  <p className="kala-pdp-custom-desc">
                    Personalize your piece with custom Hindi or English typographic prints.
                  </p>
                </div>

                <div className="kala-pdp-custom-tabs" role="tablist" aria-label="Select placement for custom text">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isBackView}
                    className={`kala-pdp-custom-tab-btn ${!isBackView ? 'active' : ''}`}
                    onClick={() => goToSlide(0, 'right')}
                  >
                    Front Print {customFrontText.trim() ? '✓' : ''}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isBackView}
                    className={`kala-pdp-custom-tab-btn ${isBackView ? 'active' : ''}`}
                    onClick={() => goToSlide(1, 'left')}
                  >
                    Back Print {customBackText.trim() ? '✓' : ''}
                  </button>
                </div>

                <div className="kala-pdp-custom-input-box">
                  <input
                    type="text"
                    className="kala-pdp-custom-input"
                    placeholder={isBackView ? 'Enter custom back lettering...' : 'Enter custom front lettering...'}
                    value={currentTextToDisplay}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 30)
                      if (isBackView) {
                        setCustomBackText(val)
                      } else {
                        setCustomFrontText(val)
                      }
                      setIsTextSelected(true)
                    }}
                    maxLength={30}
                  />
                  {currentTextToDisplay && (
                    <button
                      type="button"
                      className="kala-pdp-custom-clear"
                      onClick={() => {
                        if (isBackView) setCustomBackText('')
                        else setCustomFrontText('')
                      }}
                      aria-label="Clear custom text"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="kala-pdp-custom-footer-row">
                  <span className="kala-pdp-custom-tip">
                    ✥ Drag, rotate (↻) or resize (↘) text directly on the garment preview
                  </span>
                  <span className="kala-pdp-custom-count">{currentTextToDisplay.length}/30</span>
                </div>
              </div>
            )}

            {/* ================================================================
                SECTION D: SIZE AND VARIANT SELECTION
                ================================================================ */}
            <div className="kala-pdp-variants-section">
              {/* Color Swatches (if variants exist) */}
              {product.variants && product.variants.length > 0 && (
                <div className="kala-pdp-color-picker">
                  <div className="kala-pdp-color-label-row">
                    <span className="kala-pdp-opt-label">COLOUR:</span>
                    <strong className="kala-pdp-selected-color-name">
                      {selectedVariant?.colorName || 'Select colour'}
                    </strong>
                  </div>
                  <div className="kala-pdp-swatches-grid" role="radiogroup" aria-label="Select colour">
                    {product.variants.map((v) => {
                      const isSelected = selectedVariant?.colorName === v.colorName
                      const isWhite =
                        v.colorName.toLowerCase() === 'white' || v.color.toLowerCase() === '#ffffff'
                      return (
                        <button
                          key={v.colorName}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          aria-label={`Colour: ${v.colorName}`}
                          title={v.colorName}
                          className={`kala-pdp-swatch-btn ${isSelected ? 'active' : ''} ${isWhite ? 'white-swatch' : ''}`}
                          style={{ backgroundColor: v.color }}
                          onClick={() => handleColorSelect(v)}
                        >
                          {isSelected && (
                            <span
                              className="kala-swatch-check"
                              style={{ color: isWhite ? '#111111' : '#ffffff' }}
                            >
                              ✓
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Size Selection */}
              <div className="kala-pdp-size-picker">
                <div className="kala-pdp-size-header-row">
                  <div className="kala-pdp-size-title">
                    <span className="kala-pdp-opt-label">SIZE:</span>
                    <strong className="kala-pdp-selected-size-name">{selectedPrimarySize}</strong>
                  </div>
                  <button
                    type="button"
                    className="kala-pdp-size-guide-btn"
                    onClick={() => setIsSizeChartOpen(true)}
                    aria-haspopup="dialog"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z"/>
                      <path d="m14.5 3.5 2 2"/>
                      <path d="m11.5 6.5 2 2"/>
                      <path d="m8.5 9.5 2 2"/>
                      <path d="m5.5 12.5 2 2"/>
                    </svg>
                    <span>Size Guide</span>
                  </button>
                </div>

                {sizeError && <div className="kala-pdp-size-error-msg">{sizeError}</div>}

                {/* Size Pills Grid */}
                <div className="kala-pdp-size-grid" role="radiogroup" aria-label="Select garment size">
                  {(product.sizes && Array.isArray(product.sizes) && product.sizes.length > 0
                    ? product.sizes
                    : AVAILABLE_SIZES
                  ).map((sz) => {
                    const isSelected = selectedPrimarySize === sz
                    const isAvailable = product.available
                    return (
                      <button
                        key={sz}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={!isAvailable}
                        className={`kala-pdp-size-btn ${isSelected ? 'active' : ''} ${!isAvailable ? 'disabled' : ''}`}
                        onClick={() => handleSelectPrimarySize(sz)}
                      >
                        <span>{sz}</span>
                        {!isAvailable && <span className="kala-pdp-unavailable-line" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>

                {/* Quantity Stepper and Team Multi-Size Drawer Toggle */}
                <div className="kala-pdp-qty-bar">
                  <div className="kala-pdp-stepper-wrap">
                    <span className="kala-pdp-qty-caption">QUANTITY:</span>
                    <div className="kala-pdp-stepper">
                      <button
                        type="button"
                        className="kala-pdp-step-btn minus"
                        onClick={handleDecreasePrimaryQty}
                        disabled={primaryQty <= 1 || !product.available}
                        aria-label="Decrease quantity"
                      >
                        −
                      </button>
                      <span className="kala-pdp-step-value">{primaryQty}</span>
                      <button
                        type="button"
                        className="kala-pdp-step-btn plus"
                        onClick={handleIncreasePrimaryQty}
                        disabled={
                          !product.available ||
                          (typeof product.stock === 'number' && primaryQty >= product.stock)
                        }
                        aria-label="Increase quantity"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {product.stock !== 1 && (
                    <button
                      type="button"
                      className="kala-pdp-team-size-link"
                      onClick={() => setIsMultiSizeOpen((prev) => !prev)}
                    >
                      {isMultiSizeOpen ? '✕ Hide team size distribution' : '+ Order multiple sizes for a group'}
                    </button>
                  )}
                </div>

                {/* Team Multi-Size Distribution Drawer */}
                {isMultiSizeOpen && (
                  <div className="kala-pdp-team-drawer animate-fadeIn">
                    <div className="kala-pdp-team-header">
                      <span className="kala-pdp-team-title">Group &amp; Team Size Allocation</span>
                      <span className="kala-pdp-team-sub">Specify exact piece quantities per size</span>
                    </div>
                    <div className="kala-pdp-team-grid">
                      {productSizes.map((sz) => {
                        const qty = sizeQuantities[sz] || 0
                        const inputValue = sizeInputs[sz] !== undefined ? sizeInputs[sz] : String(qty)
                        return (
                          <div key={sz} className="kala-pdp-team-unit">
                            <span className="kala-pdp-team-tag">{sz}</span>
                            <div className="kala-pdp-team-stepper">
                              <button
                                type="button"
                                className="kala-pdp-team-step-btn minus"
                                onClick={() => handleDecreaseSizeQty(sz)}
                                disabled={qty <= 0}
                                aria-label={`Decrease ${sz}`}
                              >
                                −
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                className="kala-pdp-team-input"
                                value={inputValue}
                                onChange={(e) => handleSizeInputChange(sz, e.target.value)}
                                onBlur={() => handleSizeInputBlur(sz)}
                                aria-label={`Quantity for size ${sz}`}
                              />
                              <button
                                type="button"
                                className="kala-pdp-team-step-btn plus"
                                onClick={() => handleIncreaseSizeQty(sz)}
                                aria-label={`Increase ${sz}`}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ================================================================
                SECTION E: QUANTITY AND PURCHASE ACTIONS
                ================================================================ */}
            <div className="kala-pdp-actions-section" role="group" aria-label="Purchase actions">
              <div className="kala-pdp-main-ctas">
                <button
                  type="button"
                  className="kala-btn-royal kala-pdp-add-bag-btn"
                  onClick={handleAddToCart}
                  disabled={!product.available}
                >
                  <span>
                    {totalQuantity > 1 ? `ADD TO BAG (${totalQuantity} PIECES)` : 'ADD TO BAG'}
                  </span>
                  <span className="kala-btn-arrow" aria-hidden="true">→</span>
                </button>

                <button
                  type="button"
                  className="kala-btn-gold kala-pdp-buy-now-btn"
                  onClick={handleBuyNow}
                  disabled={!product.available}
                >
                  <span>
                    {product.available
                      ? totalQuantity > 1
                        ? `BUY NOW (${totalQuantity} PCS • ₹${totalPrice.toLocaleString('en-IN')})`
                        : 'BUY NOW'
                      : 'OUT OF STOCK'}
                  </span>
                </button>
              </div>

              {/* Added Notification Toast */}
              {addedNotification && (
                <div className="kala-pdp-toast-success animate-fadeIn" role="status">
                  ✓ Added {totalQuantity} {totalQuantity === 1 ? 'piece' : 'pieces'} to your bag (
                  {productSizes.filter((s) => (sizeQuantities[s] || 0) > 0)
                    .map((s) => `${s}: ${sizeQuantities[s]}`)
                    .join(', ')}
                  )
                </div>
              )}

              {/* Wishlist & Share Secondary Bar */}
              <div className="kala-pdp-secondary-actions">
                <button
                  type="button"
                  className={`kala-pdp-sec-btn ${isWishlisted ? 'active' : ''}`}
                  onClick={() => toggleWishlist(product.id)}
                  aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={isWishlisted ? '#B99A62' : 'none'} stroke={isWishlisted ? '#B99A62' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                  <span>{isWishlisted ? 'SAVED TO WISHLIST' : 'SAVE TO WISHLIST'}</span>
                </button>

                <button
                  type="button"
                  className={`kala-pdp-sec-btn ${shareFeedback ? 'copied' : ''}`}
                  onClick={handleShare}
                  aria-label="Share product link"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  <span>{shareFeedback || 'SHARE PIECE'}</span>
                </button>
              </div>

              {/* Reassurance Badges */}
              <div className="kala-pdp-trust-strip" aria-label="Garment and service highlights">
                <div className="kala-pdp-trust-item">
                  <span className="kala-pdp-trust-dot">◆</span>
                  <span>Combed Cotton</span>
                </div>
                <div className="kala-pdp-trust-item">
                  <span className="kala-pdp-trust-dot">◆</span>
                  <span>Nationwide Delivery</span>
                </div>
                <div className="kala-pdp-trust-item">
                  <span className="kala-pdp-trust-dot">◆</span>
                  <span>Dedicated Support</span>
                </div>
              </div>
            </div>

            {/* ================================================================
                SECTION F: PRODUCT INFORMATION & DETAILS (Expandable Accordions)
                ================================================================ */}
            <div className="kala-pdp-accordions" aria-label="Detailed garment specifications">
              {/* Accordion 1: Description & Cultural Narrative */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'narrative' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('narrative')}
                  aria-expanded={openAccordion === 'narrative'}
                >
                  <span className="kala-accordion-title">PRODUCT STORY &amp; NARRATIVE</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'narrative' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'narrative' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <p className="kala-accordion-text">{craftDetails.description}</p>
                    {highlights.length > 0 && (
                      <div className="kala-accordion-specs-grid">
                        {highlights.map((h, i) => (
                          <div key={i} className="kala-accordion-spec-row">
                            <span className="spec-label">{h.label}</span>
                            <span className="spec-val">{h.value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Accordion 2: Fabric & Material */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'materials' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('materials')}
                  aria-expanded={openAccordion === 'materials'}
                >
                  <span className="kala-accordion-title">FABRIC &amp; MATERIAL SPECIFICATIONS</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'materials' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'materials' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <p className="kala-accordion-text">{craftDetails.fabric}</p>
                    <ul className="kala-accordion-bullets">
                      <li>Bio-washed to remove fiber fuzz for an exceptionally smooth, lint-free surface.</li>
                      <li>Double-needle chain stitching across shoulders and hem for durable silhouette retention.</li>
                      <li>Lycra-ribbed collar preventing neckline deformation across multiple washes.</li>
                    </ul>
                  </div>
                )}
              </div>

              {/* Accordion 3: Craftsmanship & Technique */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'craftsmanship' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('craftsmanship')}
                  aria-expanded={openAccordion === 'craftsmanship'}
                >
                  <span className="kala-accordion-title">CRAFTSMANSHIP &amp; TECHNIQUE</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'craftsmanship' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'craftsmanship' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <div className="kala-accordion-craft-badge-row">
                      <span className="kala-badge-gold">{craftDetails.technique}</span>
                    </div>
                    <p className="kala-accordion-text">
                      {product.id === 'kala-bihari-story-premium-t-shirt'
                        ? 'Precision screen-printed graphic using eco-conscious water-based plastisol inks. Provides deep pigment saturation, razor-sharp edge contrast, and enduring washfastness. Specifically engineered for authentic heritage streetwear permanence (not embroidered).'
                        : 'Meticulously crafted with structural tension control, high-density pigment applications, and tailored finishing engineered for lasting modern distinction.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Accordion 4: Fit & Sizing */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'fit' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('fit')}
                  aria-expanded={openAccordion === 'fit'}
                >
                  <span className="kala-accordion-title">FIT, SILHOUETTE &amp; SIZING</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'fit' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'fit' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <p className="kala-accordion-text">{craftDetails.fit}</p>
                    <div className="kala-accordion-fit-note">
                      <span>Tip: Fits true to standard Indian sizing. For an exaggerated oversized streetwear aesthetic, select one size larger than your usual measurement.</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 5: Care & Handling */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'care' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('care')}
                  aria-expanded={openAccordion === 'care'}
                >
                  <span className="kala-accordion-title">CARE &amp; HANDLING</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'care' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'care' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <ul className="kala-accordion-bullets">
                      <li>Refer to the sewn-in garment care label for fabric-specific washing instructions.</li>
                      <li>Generally recommended: gentle cold wash inside out with mild liquid detergent.</li>
                      <li>Do not iron directly over printed, embellished, or embroidered artwork.</li>
                      <li>Dry in shade inside out away from direct heat to help preserve color and fabric hand feel.</li>
                      <li>Avoid harsh chemical bleaches or abrasive scrubbing.</li>
                    </ul>
                  </div>
                )}
              </div>

              {/* Accordion 6: Shipping & Support */}
              <div className="kala-accordion-item">
                <button
                  type="button"
                  className={`kala-accordion-header ${openAccordion === 'shipping' ? 'open' : ''}`}
                  onClick={() => toggleAccordion('shipping')}
                  aria-expanded={openAccordion === 'shipping'}
                >
                  <span className="kala-accordion-title">SHIPPING &amp; SUPPORT</span>
                  <span className="kala-accordion-indicator">{openAccordion === 'shipping' ? '−' : '+'}</span>
                </button>
                {openAccordion === 'shipping' && (
                  <div className="kala-accordion-body animate-fadeIn">
                    <p className="kala-accordion-text">{craftDetails.shipping}</p>
                    <ul className="kala-accordion-bullets">
                      <li>Courier delivery across serviceable pincodes in India.</li>
                      <li>Order status and tracking updates provided upon dispatch.</li>
                      <li>For order inquiries or support, contact our team at KalaOriginals@gmail.com or via WhatsApp.</li>
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ====================================================================
          SECTION G: RELATED PRODUCTS
          Gracefully hidden while the Atelier catalog is empty
          ==================================================================== */}
      {SHOW_RELATED_PRODUCTS && <SimilarProducts currentProduct={product} />}

      {/* Customer Product Reviews Section */}
      <section className="kala-pdp-reviews-wrap" aria-label="Customer product reviews">
        <ProductReviewsSection productId={product.id} />
      </section>

      {/* Size Guide Modal with CM/IN toggle & illustrations */}
      <SizeGuideModal
        isOpen={isSizeChartOpen}
        onClose={() => setIsSizeChartOpen(false)}
        productName={product.name}
        currentSelectedSize={selectedPrimarySize}
      />

      {/* High-Resolution Enlarged Image Lightbox */}
      {isLightboxOpen && (
        <div className="kala-pdp-lightbox animate-fadeIn" role="dialog" aria-modal="true" aria-label="Enlarged view">
          <div className="kala-pdp-lightbox-backdrop" onClick={() => setIsLightboxOpen(false)} />
          <div className="kala-pdp-lightbox-dialog">
            <button
              type="button"
              className="kala-pdp-lightbox-close"
              onClick={() => setIsLightboxOpen(false)}
              aria-label="Close enlarged preview"
            >
              ✕
            </button>
            <div className="kala-pdp-lightbox-frame">
              <img
                src={activeImage || product.image}
                alt={`${product.name} Enlarged Perspective`}
                className="kala-pdp-lightbox-img"
              />
            </div>
            <div className="kala-pdp-lightbox-caption">
              <span className="caption-title">{product.name}</span>
              <span className="caption-sub">{isBackView ? 'Back Perspective' : 'Front Perspective'}</span>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

/**
 * Top-Level Route Container for Product Details.
 * Executes ONLY 5 unconditional hooks before rendering loading, 404, or the ProductDetailsView child.
 */
export const ProductDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  // Support legacy URL alias: 'kala-bihari-story-tshirt' resolves to canonical 'kala-bihari-story-premium-t-shirt'
  const resolvedId = id === 'kala-bihari-story-tshirt' ? 'kala-bihari-story-premium-t-shirt' : (id || '')
  const [searchParams] = useSearchParams()
  const initialColorParam = searchParams.get('color')

  const [product, setProduct] = useState<Product | null>(() => {
    return PRODUCTS.find((p) => p.id === resolvedId) || null
  })
  const [isLoading, setIsLoading] = useState<boolean>(() => !PRODUCTS.some((p) => p.id === resolvedId))

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    if (!resolvedId) return
    let isMounted = true
    setIsLoading(true)

    fetchProductById(resolvedId)
      .then((liveProduct) => {
        if (isMounted) {
          setProduct(liveProduct)
          setIsLoading(false)
        }
      })
      .catch((err) => {
        console.error('[ProductDetails] fetchProductById error:', err)
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [resolvedId])

  // 1. Loading State
  if (isLoading) {
    return (
      <main className="kala-container kala-not-found-box">
        <p className="kala-body" style={{ color: 'var(--kala-text-secondary)', padding: '4rem 0', textAlign: 'center' }}>
          Loading product details...
        </p>
      </main>
    )
  }

  // 2. Product Not Found State
  if (!product) {
    return (
      <main className="kala-container kala-not-found-box">
        <p className="kala-display" style={{ color: 'var(--kala-orange)', marginBottom: '0.5rem' }}>
          404
        </p>
        <h1 className="kala-h2" style={{ marginBottom: '1rem' }}>
          PRODUCT NOT FOUND
        </h1>
        <p className="kala-body" style={{ color: 'var(--kala-text-secondary)', marginBottom: '2rem' }}>
          The piece you are searching for is currently unavailable in the KALA Atelier.
        </p>
        <Link to="/" className="kala-btn-royal">
          <span>RETURN TO HOMEPAGE</span>
        </Link>
      </main>
    )
  }

  // 3. Render Product View (key ensures fresh mounting across different products)
  return <ProductDetailsView key={product.id} product={product} initialColorParam={initialColorParam} />
}

export default ProductDetails
