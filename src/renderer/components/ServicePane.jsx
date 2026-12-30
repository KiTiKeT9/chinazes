import {paneDrag} from './WorkspaceTools.jsx';
import { SplitTools } from './SplitTools.jsx';
import { HubIcon } from './HubPopover.jsx';
import { useHub, privateService } from '../hub.js';
import GuestLife from './GuestLife.jsx';
import React, { useCallback } from 'react';
import { TikTokShortcut, TikTokView } from './TikTok.jsx';
import ServiceView from './ServiceView.jsx';
import TabbedServiceView from './TabbedServiceView.jsx';
import ZapretPanel from './ZapretPanel.jsx';
import OrganizerPanel from './OrganizerPanel.jsx';
import { BrandIcon } from './Icons.jsx';
import { paneSlots } from '../panes.js';

export default function ServicePane({
  glass,
  theme,
  service,
  slot,
  panes,
  dispatch,
  ratio,
  axis,
  focus,
  setFocus,
  applyLayout,
  detach,
  views,
  onSettings,
  covered,
  registry,
  rememberClosed,
  pendingRestore,
}) {
  const primary = slot === panes.left;
  const masked = useHub().streamer && privateService(service);
  const index = paneSlots(panes).indexOf(slot);
  const visible = focus ? slot === focus : index >= 0;
  const split = !!panes.right;
  const backLabel = panes.extra ? 'Вернуть все панели' : 'Вернуть обе панели';
  const registerRef = useCallback(
    (el) => {
      if (el) views.current[slot] = el;
      else delete views.current[slot];
    },
    [views, slot],
  );
  const tiktok = (service.account || service.id) === 'tiktok';
  const View = tiktok ? TikTokView : service.tabbed ? TabbedServiceView : ServiceView;
  // Never reparent a webview. Chromium destroys the guest when a node moves.
  return (
    <div
      data-slot={slot}
      data-cell={index}
      data-styled={theme ? 'yes' : undefined}
      className={'pane ' + (visible ? (primary ? 'pane--primary' : 'pane--secondary') : 'pane--background')}
      style={
        visible
          ? {
              ...(theme && { '--frame': theme.color, '--rad': theme.radius + 'px', '--glass-opacity': theme.opacity / 100 }),
              order: primary ? 0 : 2,
              flex: primary && split && !focus ? '0 0 calc(' + ratio * 100 + '% - 4px)' : undefined,
            }
          : { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none', opacity: 0 }
      }
      inert={visible ? undefined : ''}
    >
      {visible && (split || (glass && !service.tabbed)) && (
        <div className="pane__header">
          {glass && (
            <span className="pane-logo" data-icon={service.icon} style={{ '--accent': service.accent }}>
              {service.iconUrl ? <img src={service.iconUrl} alt="" /> : <BrandIcon id={service.icon} />}
            </span>
          )}
          {split&&!focus&&<button className="pane-grip" title="Перетащи на другую панель" aria-label="Переставить панель" onPointerDown={e=>paneDrag(e,slot,dispatch)}>⠿</button>}
          <span className="pane__name">{service.name}</span>
          {tiktok && onSettings && <TikTokShortcut settings={onSettings} />}
          {split && (
            <>
              {primary && !focus && <SplitTools axis={axis} ratio={ratio} applyLayout={applyLayout} />}
              {primary && !focus && (
                <button
                  className="pane__swap"
                  title={panes.extra ? 'Поменять местами первые две панели' : 'Поменять местами'}
                  aria-label={panes.extra ? 'Поменять местами первые две панели' : 'Поменять местами'}
                  onClick={() => dispatch({ type: 'swap' })}
                >
                  ⇄
                </button>
              )}
              <button
                className="hub-icon pane-focus"
                aria-pressed={!!focus}
                title={focus ? backLabel + ' · Esc' : 'Развернуть панель'}
                aria-label={focus ? backLabel : 'Развернуть панель'}
                onClick={() => setFocus(focus ? null : slot)}
              >
                <HubIcon name={focus ? (axis === 'column' ? 'stack' : 'side') : 'full'} />
              </button>
              {!service.virtual && detach && (
                <button
                  className="hub-icon pane-pop"
                  title="Открепить в отдельное окно с перезагрузкой"
                  onClick={() => detach(slot)}
                >
                  <HubIcon name="pop" />
                </button>
              )}
              <button
                className="pane__close"
                aria-label={'Закрыть ' + service.name}
                onClick={() => dispatch({ type: 'closeAt', slot })}
              >
                ×
              </button>
            </>
          )}
        </div>
      )}
      {visible && masked && <div className="stream-cover" role="status">
        <strong>Режим стримера</strong>
        <span>Содержимое скрыто. Вкладка продолжает работать.</span>
      </div>}
      <div className="pane__body" key="body" inert={masked ? '' : undefined}
        style={masked ? {visibility:'hidden',opacity:0,pointerEvents:'none',position:'absolute',inset:0} : undefined}>
        {service.virtual === 'zapret' ? (
          <ZapretPanel visible={visible} onOpenSettings={onSettings} />
        ) : service.virtual === 'organizer' ? (
          <OrganizerPanel visible={visible} />
        ) : (
          <GuestLife service={service} active={visible || service.tabbed} getView={() => views.current[slot]}>
            <View
              service={service}
              visible={visible}
              {...(tiktok ? { settings: onSettings, covered } : {})}
              mediaServiceId={slot}
              registerRef={registerRef}
              registry={registry}
              rememberClosed={rememberClosed}
              pendingRestore={pendingRestore}
            />
          </GuestLife>
        )}
      </div>
    </div>
  );
}
