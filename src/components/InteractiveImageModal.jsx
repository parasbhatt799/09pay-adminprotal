import React, { useState, useEffect } from 'react';
import { ZoomIn, ZoomOut, RotateCw, RefreshCcw, X } from 'lucide-react';

export default function InteractiveImageModal({ imageUrl, title = "Payment Proof Screenshot", onClose }) {
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setRotation(0);
  }, [imageUrl]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleWheel = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const delta = e.deltaY > 0 ? -0.15 : 0.15;
    setScale((prevScale) => {
      const newScale = Math.min(Math.max(0.6, prevScale + delta), 4);
      return Number(newScale.toFixed(2));
    });
  };

  const handleMouseDown = (e) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({
      x: e.clientX - position.x,
      y: e.clientY - position.y
    });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    e.preventDefault();
    setPosition({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleZoomIn = () => setScale((prev) => Math.min(prev + 0.25, 4));
  const handleZoomOut = () => setScale((prev) => Math.max(prev - 0.25, 0.6));
  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);
  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setRotation(0);
  };

  if (!imageUrl) return null;

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: 'rgba(3, 7, 18, 0.88)',
        backdropFilter: 'blur(12px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justify: 'center',
        padding: '1rem',
        boxSizing: 'border-box'
      }}
      onClick={onClose}
    >
      {/* Sleek Compact Modal Container - 390px Width (Exact Match to Screenshot 81) */}
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '90vw',
          maxWidth: '390px',
          margin: 'auto',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '20px',
          border: '1px solid rgba(99, 102, 241, 0.3)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.95), 0 0 30px rgba(99, 102, 241, 0.2)',
          overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(15, 23, 42, 0.99) 0%, rgba(10, 15, 30, 0.99) 100%)'
        }}
      >
        {/* ABSOLUTE TOP RIGHT CORNER CLOSE BUTTON */}
        <button
          onClick={onClose}
          title="Close (Esc)"
          style={{
            position: 'absolute',
            top: '6px',
            right: '8px',
            zIndex: 100,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justify: 'center',
            cursor: 'pointer',
            padding: 0,
            lineHeight: 1,
            transition: 'all 0.2s ease'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#ffffff';
            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.12)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--text-muted)';
            e.currentTarget.style.background = 'transparent';
          }}
        >
          <X size={20} style={{ display: 'block', margin: 'auto' }} />
        </button>

        {/* 1. Modal Header Bar */}
        <div
          style={{
            padding: '0.85rem 3.5rem 0.85rem 1.25rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(15, 23, 42, 0.8)',
            width: '100%',
            boxSizing: 'border-box'
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {title}
          </h3>
        </div>

        {/* 2. Controls Bar (100% Exact Match to DevTools Screenshot 81) */}
        <div
          style={{
            padding: '0.65rem 1rem',
            background: 'rgba(11, 15, 25, 0.95)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-evenly',
            gap: '2rem',
            width: '100%',
            boxSizing: 'border-box'
          }}
        >
          {/* Zoom Group */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              onClick={handleZoomOut}
              title="Zoom Out (-)"
              className="btn-secondary"
              style={{
                padding: '0.35rem 0.6rem',
                fontSize: '0.75rem',
                borderRadius: '8px'
              }}
            >
              <ZoomOut size={14} />
            </button>

            <span
              style={{
                fontSize: '0.775rem',
                fontWeight: 800,
                color: 'var(--accent-cyan)',
                minWidth: '44px',
                textAlign: 'center',
                fontFamily: 'var(--font-mono)',
                background: 'rgba(6, 182, 212, 0.12)',
                padding: '0.2rem 0.4rem',
                borderRadius: '6px'
              }}
            >
              {Math.round(scale * 100)}%
            </span>

            <button
              onClick={handleZoomIn}
              title="Zoom In (+)"
              className="btn-secondary"
              style={{
                padding: '0.35rem 0.6rem',
                fontSize: '0.75rem',
                borderRadius: '8px'
              }}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          {/* Action Group */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <button
              onClick={handleRotate}
              title="Rotate 90°"
              className="btn-secondary"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.75rem',
                borderRadius: '8px',
                gap: '0.3rem'
              }}
            >
              <RotateCw size={13} />
              <span>Rotate</span>
            </button>

            <button
              onClick={handleReset}
              title="Reset Zoom & Position"
              className="btn-secondary"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.75rem',
                borderRadius: '8px',
                gap: '0.3rem'
              }}
            >
              <RefreshCcw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* 3. 100% HORIZONTALLY & VERTICALLY CENTERED IMAGE VIEWPORT */}
        <div
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onDoubleClick={handleReset}
          style={{
            position: 'relative',
            height: '430px',
            maxHeight: '58vh',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justify: 'center',
            cursor: isDragging ? 'grabbing' : scale > 1 ? 'grab' : 'default',
            userSelect: 'none',
            padding: '0.75rem',
            background: 'radial-gradient(circle at center, rgba(15, 23, 42, 0.5) 0%, rgba(2, 6, 23, 0.95) 100%)',
            boxSizing: 'border-box'
          }}
        >
          <img
            src={imageUrl}
            alt={title}
            draggable={false}
            style={{
              maxHeight: '100%',
              maxWidth: '100%',
              objectFit: 'contain',
              margin: '0 auto',
              display: 'block',
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale}) rotate(${rotation}deg)`,
              transition: isDragging ? 'none' : 'transform 0.15s ease-out',
              borderRadius: '10px',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.7)'
            }}
          />
        </div>

        {/* 4. Bottom Hint Footer Bar */}
        <div
          style={{
            padding: '0.5rem 0.85rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(15, 23, 42, 0.8)',
            fontSize: '0.7rem',
            color: 'var(--text-muted)',
            textAlign: 'center'
          }}
        >
          💡 Scroll wheel to zoom • Drag to move • Double-click to reset
        </div>
      </div>
    </div>
  );
}
