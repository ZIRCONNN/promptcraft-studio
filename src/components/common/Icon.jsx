import React from 'react';
import * as LucideIcons from 'lucide-react';

/**
 * Standardized Icon component.
 * Can render:
 * 1. A Lucide icon component by name string (e.g. name="Sparkles") or passed directly as component.
 * 2. An SVG sprite symbol from public/icons.svg (e.g. sprite="github-icon").
 */
export default function Icon({
  name,
  component: Component,
  sprite,
  size = 18,
  className = '',
  title,
  ...props
}) {
  if (sprite) {
    return (
      <svg
        className={`inline-block shrink-0 align-middle ${className}`}
        width={size}
        height={size}
        aria-hidden={!title}
        role={title ? 'img' : 'presentation'}
        {...props}
      >
        {title && <title>{title}</title>}
        <use href={`/icons.svg#${sprite}`} />
      </svg>
    );
  }

  const ResolvedComponent = Component || (name && LucideIcons[name]) || LucideIcons.HelpCircle;

  return (
    <ResolvedComponent
      size={size}
      className={`shrink-0 ${className}`}
      aria-hidden={!title}
      {...props}
    />
  );
}
