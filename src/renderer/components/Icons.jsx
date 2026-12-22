import React from 'react';

// Minimal monochrome brand marks. We paint them with `currentColor` so the
// sidebar can color them per-service.

export function GlassIcon({ children, accent, size = 58, borderRadius, className = '' }) {
  return (
    <div
      className={`glass-icon ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: borderRadius ?? Math.round(size * 0.28),
        '--glass-tint': accent || '#5865f2',
      }}
    >
      <div className="glass-icon__tint" />
      <div className="glass-icon__content">
        {children}
      </div>
    </div>
  );
}

export function ServiceIcon({ id, accent, size = 58, ...props }) {
  return (
    <GlassIcon accent={accent} size={size}>
      <BrandIcon id={id} width="100%" height="100%" {...props} />
    </GlassIcon>
  );
}

export function TelegramIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M21.94 4.66c.29-1.34-.49-1.86-1.39-1.52L2.69 9.99c-1.23.48-1.21 1.17-.21 1.48l4.61 1.44 1.78 5.36c.18.49.34.67.71.67.27 0 .39-.12.55-.27l2.21-2.13 4.6 3.4c.84.47 1.45.23 1.66-.78l3.34-15.5zm-7.84 7.13L7.6 17.21l-.36-2.84 9.32-8.42c.41-.36-.09-.55-.62-.2L4.45 13.16l-2.04-.64L19.7 5.61l-5.6 6.18z" />
    </svg>
  );
}

export function DiscordIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M19.54 5.56A18.16 18.16 0 0 0 15.1 4.2a.07.07 0 0 0-.07.03c-.19.34-.4.78-.55 1.12a16.78 16.78 0 0 0-4.96 0 11.36 11.36 0 0 0-.56-1.12.07.07 0 0 0-.07-.03A18.1 18.1 0 0 0 4.45 5.56a.06.06 0 0 0-.03.02C1.63 9.66.9 13.63 1.26 17.56a.08.08 0 0 0 .03.05 18.3 18.3 0 0 0 5.48 2.75.07.07 0 0 0 .08-.03c.42-.57.8-1.17 1.12-1.8a.07.07 0 0 0-.04-.1c-.6-.22-1.17-.5-1.72-.81a.07.07 0 0 1 0-.12c.11-.09.23-.18.34-.27a.07.07 0 0 1 .07 0c3.6 1.64 7.5 1.64 11.05 0a.07.07 0 0 1 .07 0c.11.1.23.19.35.27.06.05.06.15 0 .12-.55.32-1.13.6-1.72.81a.07.07 0 0 0-.04.1c.33.63.71 1.23 1.12 1.8a.07.07 0 0 0 .08.03 18.24 18.24 0 0 0 5.48-2.75.07.07 0 0 0 .03-.05c.43-4.54-.72-8.48-3.07-11.98a.05.05 0 0 0-.03-.02ZM8.52 15.17c-1.08 0-1.96-.99-1.96-2.2 0-1.22.86-2.21 1.96-2.21 1.1 0 1.98 1 1.96 2.2 0 1.22-.87 2.21-1.96 2.21Zm6.97 0c-1.07 0-1.96-.99-1.96-2.2 0-1.22.86-2.21 1.96-2.21 1.1 0 1.98 1 1.96 2.2 0 1.22-.86 2.21-1.96 2.21Z" />
    </svg>
  );
}

// Lolka brand mark from https://lolka.app/static/favicon/icon.svg
export function LolkaIcon(props) {
  return (
    <svg viewBox="0 0 512 512" width="28" height="28" {...props}>
      <circle cx="256" cy="256" r="256" fill="white" />
      <path fill="#1c1c1c" fillRule="evenodd" d="M162.187 124C166.424 134.478 176.685 141.865 188.672 141.865H324.33C336.316 141.865 346.576 134.478 350.813 124H363.6C387.259 124 406.44 143.198 406.44 166.878V320.525H435V345.536C435 385.004 403.033 417 363.6 417H149.402C109.969 417 78 385.005 78 345.536V320.525H106.56V166.878C106.56 143.198 125.742 124 149.402 124H162.187ZM148.975 228.543C144.223 236.268 141.48 245.363 141.48 255.099C141.48 283.113 164.169 305.823 192.158 305.823C213.575 305.823 231.888 292.524 239.308 273.728L216.175 262.157C214.181 273.102 204.608 281.4 193.096 281.4C180.139 281.4 169.634 270.887 169.634 257.917C169.634 251.771 171.995 246.177 175.857 241.991L148.975 228.543ZM339.949 242.101C343.751 246.275 346.069 251.825 346.069 257.917C346.069 270.887 335.565 281.4 322.607 281.4C311.148 281.4 301.609 273.178 299.556 262.306L274.891 274.643C282.537 292.955 300.601 305.823 321.669 305.823C349.658 305.823 372.347 283.113 372.347 255.099C372.347 245.716 369.797 236.93 365.36 229.391L339.949 242.101Z" />
      <path fill="#fd57a8" d="M363.75 95C403.238 95.0003 435.25 127.087 435.251 166.667V202.499H453.125C462.997 202.499 471 210.522 471 220.417V292.084C471 301.979 462.997 310 453.125 310H417.376V166.667C417.376 136.982 393.366 112.916 363.75 112.916H342.3L342.278 113.838C341.799 123.304 333.989 130.832 324.426 130.832H188.576C179.013 130.832 171.201 123.305 170.722 113.838L170.7 112.916H149.251C119.635 112.916 95.626 136.982 95.6257 166.667V310H59.8746C50.003 310 42.0003 301.978 42 292.084V220.417C42.0001 210.522 50.0029 202.499 59.8746 202.499H77.7492V166.667C77.7496 127.087 109.763 95 149.251 95H363.75Z" />
    </svg>
  );
}

export function YoutubeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M23.5 7.1a3 3 0 0 0-2.1-2.1C19.6 4.5 12 4.5 12 4.5s-7.6 0-9.4.5A3 3 0 0 0 .5 7.1 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 4.9 3 3 0 0 0 2.1 2.1c1.8.5 9.4.5 9.4.5s7.6 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-4.9ZM9.75 15.5v-7l6.5 3.5-6.5 3.5Z" />
    </svg>
  );
}

export function TiktokIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M16.5 3.5c.3 1.9 1.4 3.4 3 4.2.8.4 1.7.6 2.6.6v3.2c-1.7.1-3.4-.4-4.9-1.2-.6-.3-1.1-.7-1.6-1.1v7.3c0 4-3.3 7.2-7.3 7.2a7.2 7.2 0 1 1 .5-14.4v3.3a4 4 0 1 0 3.5 4V3.5h4.2Z" />
    </svg>
  );
}

export function SteamIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M12 2a10 10 0 0 0-9.94 8.9l5.38 2.22a2.85 2.85 0 0 1 1.6-.48h.15l2.4-3.46v-.05a3.8 3.8 0 1 1 3.81 3.82h-.09l-3.4 2.43a2.84 2.84 0 0 1-5.66.3L2.12 14a10 10 0 1 0 9.88-12Zm-4.7 15.13-1.24-.51a2.15 2.15 0 1 0 1.25.5Zm9.25-6.55a2.54 2.54 0 1 0-2.54-2.54 2.54 2.54 0 0 0 2.54 2.54Z" />
    </svg>
  );
}

export function GoogleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" {...props}>
      <path fill="#4285F4" d="M21.6 12.23c0-.73-.07-1.43-.19-2.1H12v4h5.38a4.6 4.6 0 0 1-2 3.02v2.52h3.24c1.9-1.74 3-4.31 3-7.44Z"/>
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.89 6.62-2.42l-3.24-2.52c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.6-4.12H3.07v2.6A10 10 0 0 0 12 22Z"/>
      <path fill="#FBBC05" d="M6.4 13.9a5.98 5.98 0 0 1 0-3.82V7.48H3.06a10 10 0 0 0 0 9.02L6.4 13.9Z"/>
      <path fill="#EA4335" d="M12 5.98c1.47 0 2.78.5 3.82 1.5l2.86-2.87C16.96 2.99 14.7 2 12 2a10 10 0 0 0-8.94 5.48L6.4 10.08c.8-2.36 3-4.1 5.6-4.1Z"/>
    </svg>
  );
}

export function GmailIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" {...props}>
      <path fill="#4285F4" d="M22 7.4v10.1a2 2 0 0 1-2 2h-2.4V11l-5.6 4.1L6.4 11v8.5H4a2 2 0 0 1-2-2V7.4l1.6-1.2L12 12.4l8.4-6.2L22 7.4Z"/>
      <path fill="#34A853" d="M22 7.4V5.5A1.5 1.5 0 0 0 19.7 4.3L17.6 5.8v5.2L22 7.4Z"/>
      <path fill="#FBBC04" d="M2 7.4V5.5A1.5 1.5 0 0 1 4.3 4.3L6.4 5.8v5.2L2 7.4Z"/>
      <path fill="#EA4335" d="M6.4 5.8 12 9.9l5.6-4.1V11l-5.6 4.1L6.4 11V5.8Z"/>
      <path fill="#C5221F" d="M6.4 5.8 12 9.9l5.6-4.1.1-.1V4.3a.5.5 0 0 0-.8-.4L12 7 7.1 3.9a.5.5 0 0 0-.8.4v1.4l.1.1Z"/>
    </svg>
  );
}

export function ReloadIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 12a9 9 0 0 1 15.6-6.1" />
      <path d="M21 4v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.6 6.1" />
      <path d="M3 20v-5h5" />
    </svg>
  );
}

export function SettingsIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1A2 2 0 1 1 4.3 16.7l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1A2 2 0 1 1 7.3 4.3l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1A2 2 0 1 1 19.7 7l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  );
}

export function NotesIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <path d="M14 3v6h6" />
      <path d="M9 13h6" />
      <path d="M9 17h4" />
    </svg>
  );
}

export function ShareIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </svg>
  );
}

export function AppsIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

export function AIIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 2 L13.5 8 L20 9.5 L13.5 11 L12 17 L10.5 11 L4 9.5 L10.5 8 Z" />
      <path d="M18 16 L18.7 18.3 L21 19 L18.7 19.7 L18 22 L17.3 19.7 L15 19 L17.3 18.3 Z" />
    </svg>
  );
}

export function ShieldIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    </svg>
  );
}

export function TwitchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M4 2 2 6v14h5v3h3l3-3h4l5-5V2H4Zm16 11-3 3h-5l-3 3v-3H6V4h14v9ZM11 8h2v6h-2V8Zm5 0h2v6h-2V8Z"/>
    </svg>
  );
}

export function VKIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M12.785 16.241s.288-.032.435-.193c.135-.148.131-.425.131-.425s-.019-1.302.581-1.494c.59-.19 1.347 1.265 2.151 1.825.608.422 1.07.33 1.07.33l2.149-.03s1.124-.07.59-.957c-.043-.072-.31-.654-1.601-1.857-1.349-1.255-1.169-1.052.456-3.222.989-1.32 1.385-2.126 1.262-2.471-.118-.328-.846-.241-.846-.241l-2.42.015s-.18-.025-.312.054c-.13.077-.214.257-.214.257s-.382 1.02-.892 1.887c-1.073 1.832-1.502 1.928-1.677 1.815-.408-.264-.306-1.064-.306-1.633 0-1.776.27-2.515-.523-2.706-.264-.063-.458-.105-1.13-.112-.864-.009-1.595.003-2.009.206-.275.135-.488.436-.358.453.16.022.523.099.715.36.249.337.24 1.092.24 1.092s.142 2.083-.336 2.341c-.328.177-.778-.184-1.735-1.846-.49-.85-.86-1.79-.86-1.79s-.072-.176-.198-.27c-.154-.114-.37-.151-.37-.151l-2.3.015s-.346.01-.473.16c-.114.134-.009.41-.009.41s1.802 4.215 3.842 6.34c1.872 1.948 3.998 1.82 3.998 1.82h.962Z"/>
    </svg>
  );
}

export function InstagramIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
    </svg>
  );
}

export function PinterestIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.403.042-3.438.218-.93 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 0 1 .083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.631-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0z"/>
    </svg>
  );
}

export function XIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
    </svg>
  );
}

export function SpotifyIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.586 14.424a.622.622 0 0 1-.857.207c-2.348-1.435-5.304-1.76-8.785-.964a.622.622 0 1 1-.277-1.215c3.809-.871 7.077-.496 9.713 1.115.293.18.387.563.206.857zm1.223-2.722a.78.78 0 0 1-1.072.257c-2.687-1.652-6.785-2.131-9.965-1.166a.78.78 0 1 1-.453-1.494c3.633-1.102 8.147-.568 11.234 1.331.366.225.482.706.256 1.072zm.105-2.835c-3.223-1.914-8.54-2.09-11.618-1.156a.935.935 0 1 1-.542-1.79c3.532-1.072 9.404-.865 13.115 1.338a.936.936 0 0 1-.955 1.609z"/>
    </svg>
  );
}

export function YandexMusicIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" {...props}>
      <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Zm-1-13v8.27a3 3 0 1 0 2 2.83V9h2V7Z"/>
    </svg>
  );
}

export function ZapretIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" {...props}>
      <path d="M13 2 3 14h7l-1 8 11-13h-7l1-7z" />
    </svg>
  );
}

export function OrganizerIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 7h8M8 11h8M8 15h5" />
      <path d="M16 3v4" />
    </svg>
  );
}

export function SparklesIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .962 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .962L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.962 0z"/>
      <path d="M20 3v4"/>
      <path d="M22 5h-4"/>
      <path d="M4 17v2"/>
      <path d="M5 18H3"/>
    </svg>
  );
}

export function DownloadIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="7 10 12 15 17 10"/>
      <line x1="12" y1="15" x2="12" y2="3"/>
    </svg>
  );
}

export function PlayIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <polygon points="5 3 19 12 5 21 5 3"/>
    </svg>
  );
}

export function PauseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="6" y="4" width="4" height="16"/>
      <rect x="14" y="4" width="4" height="16"/>
    </svg>
  );
}

export function MaximizeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <polyline points="15 3 21 3 21 9"/>
      <polyline points="9 21 3 21 3 15"/>
      <line x1="21" y1="3" x2="14" y2="10"/>
      <line x1="3" y1="21" x2="10" y2="14"/>
    </svg>
  );
}

export function MinimizeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <polyline points="4 14 10 14 10 20"/>
      <polyline points="20 10 14 10 14 4"/>
      <line x1="14" y1="10" x2="21" y2="3"/>
      <line x1="3" y1="21" x2="10" y2="14"/>
    </svg>
  );
}

export function MicIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" y1="19" x2="12" y2="23"/>
      <line x1="8" y1="23" x2="16" y2="23"/>
    </svg>
  );
}

export function MessageIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
  );
}

export function SendIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <line x1="22" y1="2" x2="11" y2="13"/>
      <polygon points="22 2 15 22 11 13 2 9 22 2"/>
    </svg>
  );
}

export function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="11" cy="11" r="8"/>
      <line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
  );
}

export function MusicIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 18V5l12-2v13"/>
      <circle cx="6" cy="18" r="3"/>
      <circle cx="18" cy="16" r="3"/>
    </svg>
  );
}

export function ExternalWindowIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
      <polyline points="15 3 21 3 21 9"/>
      <line x1="21" y1="3" x2="10" y2="14"/>
    </svg>
  );
}

export function BrandIcon({ id, ...props }) {
  switch (id) {
    case 'zapret':    return <ZapretIcon {...props} />;
    case 'organizer': return <OrganizerIcon {...props} />;
    case 'telegram': return <TelegramIcon {...props} />;
    case 'discord':  return <DiscordIcon {...props} />;
    case 'lolka':    return <LolkaIcon {...props} />;
    case 'youtube':  return <YoutubeIcon {...props} />;
    case 'tiktok':   return <TiktokIcon {...props} />;
    case 'steam':    return <SteamIcon {...props} />;
    case 'google':   return <GoogleIcon {...props} />;
    case 'gmail':    return <GmailIcon {...props} />;
    case 'twitch':   return <TwitchIcon {...props} />;
    case 'vk':       return <VKIcon {...props} />;
    case 'instagram':return <InstagramIcon {...props} />;
    case 'x':        return <XIcon {...props} />;
    case 'pinterest':return <PinterestIcon {...props} />;
    case 'spotify':  return <SpotifyIcon {...props} />;
    case 'yamusic':  return <YandexMusicIcon {...props} />;
    default:         return null;
  }
}
