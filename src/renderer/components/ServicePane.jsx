import { SplitTools } from './SplitTools.jsx';
import { HubIcon } from './HubPopover.jsx';
import GuestLife from './GuestLife.jsx';
import React, { useCallback } from 'react';
import ServiceView from './ServiceView.jsx';
import TabbedServiceView from './TabbedServiceView.jsx';
import ZapretPanel from './ZapretPanel.jsx';
import OrganizerPanel from './OrganizerPanel.jsx';
import { BrandIcon } from './Icons.jsx';

export default function ServicePane({
  glass,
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
}) {
  const primary = slot === panes.left;
  const visible = focus ? slot === focus : primary || slot === panes.right;
  const split = !!panes.right;
  const registerRef = useCallback(
    (el) => {
      if (el) views.current[slot] = el;
      else delete views.current[slot];
    },
    [views, slot],
  );
  const View = service.tabbed ? TabbedServiceView : ServiceView;
  // Never reparent a webview. Chromium destroys the guest when a node moves.
  return (
    <div
      data-slot={slot}
      className={'pane ' + (visible ? (primary ? 'pane--primary' : 'pane--secondary') : 'pane--background')}
      style={
        visible
          ? {
              order: primary ? 0 : 2,
              flex: primary && split && !focus ? '0 0 calc(' + ratio * 100 + '% - 4px)' : undefined,
            }
          : { position: 'absolute', inset: 0, visibility: 'hidden', pointerEvents: 'none', opacity: 0 }
      }
      inert={visible ? undefined : ''}
    >
      {visible && (split || (glass && !service.tabbed)) && (
        <div className="pane__header">
          {glass && <span className="pane-logo" data-icon={service.icon} style={{'--accent':service.accent}}>
            {service.iconUrl ? <img src={service.iconUrl} alt=""/> : <BrandIcon id={service.icon}/>}
          </span>}
          <span className="pane__name">{service.name}</span>
          {split && <>
          {primary && !focus && <SplitTools axis={axis} ratio={ratio} applyLayout={applyLayout} />}
          {primary && !focus && (
            <button
              className="pane__swap"
              title="Поменять местами"
              aria-label="Поменять местами"
              onClick={() => dispatch({ type: 'swap' })}
            >
              ⇄
            </button>
          )}
          <button
            className="hub-icon pane-focus"
            aria-pressed={!!focus}
            title={focus ? 'Вернуть обе панели · Esc' : 'Развернуть панель'}
            aria-label={focus ? 'Вернуть обе панели' : 'Развернуть панель'}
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
            onClick={() => dispatch({ type: primary ? 'closeLeft' : 'closeRight' })}
          >
            ×
          </button>
          </>}
        </div>
      )}
      <div className="pane__body" key="body">
        {service.virtual === 'zapret' ? (
          <ZapretPanel visible={visible} onOpenSettings={onSettings} />
        ) : service.virtual === 'organizer' ? (
          <OrganizerPanel visible={visible} />
        ) : (
          <GuestLife service={service} active={visible || service.tabbed} getView={() => views.current[slot]}>
            <View service={service} visible={visible} mediaServiceId={slot} registerRef={registerRef} />
          </GuestLife>
        )}
      </div>
    </div>
  );
}
