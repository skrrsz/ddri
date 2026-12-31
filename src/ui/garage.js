// Modular garage UI for chassis and parts.json customization.

import { isPartCompatible, syncEquippedPartState } from '../core/state.js';
import { createColorTrianglePicker } from './colorPicker.js';

export function createGarage(state, { onToggle, onSelectChassis, onEquipPart, onPaintChange } = {}) {
  const panel = document.getElementById('garage-panel');
  const body = document.getElementById('garage-body');
  const btnClose = document.getElementById('btn-garage-close');
  const btnToggle = document.getElementById('btn-garage');
  const btnMenu = document.getElementById('btn-garage-menu');
  let menuOpen = false;

  function render() {
    if (!body) return;
    body.textContent = '';

    const chassisList = (state.data.chassisList || []).filter((c) => c.id === 'sil80');
    const compatibleParts = (state.data.parts || []).filter((p) => isPartCompatible(p, state.activeChassisId));

    // Seção 1: Chassis
    const chassisTitle = document.createElement('h3');
    chassisTitle.textContent = 'Chassis';
    chassisTitle.style.margin = '0 0 8px';
    body.appendChild(chassisTitle);

    const chassisWrap = document.createElement('div');
    chassisWrap.style.display = 'flex';
    chassisWrap.style.flexWrap = 'wrap';
    chassisWrap.style.gap = '6px';
    chassisWrap.style.marginBottom = '14px';

    for (const ch of chassisList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'icon-btn';
      const active = ch.id === state.activeChassisId;
      btn.textContent = active ? `${ch.name} (Ativo)` : ch.name;
      btn.classList.toggle('active', active);
      btn.addEventListener('click', () => {
        onSelectChassis?.(ch.id);
        render();
      });
      chassisWrap.appendChild(btn);
    }
    body.appendChild(chassisWrap);

    // Seção 2: Peças agrupadas por slot
    const slots = [...new Set(compatibleParts.map((p) => p.slot).filter(Boolean))];
    if (!slots.length) {
      const empty = document.createElement('p');
      empty.className = 'garage-empty';
      empty.textContent = 'Nenhuma peça compatível encontrada em parts.json.';
      body.appendChild(empty);
    } else {
      for (const slot of slots) {
        const groupTitle = document.createElement('h3');
        groupTitle.textContent = `Slot: ${slot}`;
        groupTitle.style.margin = '10px 0 6px';
        body.appendChild(groupTitle);

        const list = document.createElement('div');
        list.style.display = 'flex';
        list.style.flexDirection = 'column';
        list.style.gap = '6px';

        const slotParts = compatibleParts.filter((p) => p.slot === slot);
        for (const part of slotParts) {
          const equippedId = state.equippedParts?.[slot];
          const isEquipped = equippedId === part.id;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'icon-btn';
          btn.style.width = '100%';
          btn.style.textAlign = 'left';
          btn.classList.toggle('active', isEquipped);
          btn.textContent = `${part.name} · ${part.brand || 'OEM'} (T${part.tier ?? 1})${isEquipped ? ' · Equipado' : ''}`;

          btn.addEventListener('click', () => {
            syncEquippedPartState(state, slot, part.id);
            onEquipPart?.(slot, part);
            render();
          });
          list.appendChild(btn);
        }
        body.appendChild(list);
      }
    }

    // Seção 3: Pintura (seletor livre)
    const paintTitle = document.createElement('h3');
    paintTitle.textContent = 'Pintura';
    paintTitle.style.margin = '12px 0 8px';
    body.appendChild(paintTitle);

    const pickerWrap = document.createElement('div');
    body.appendChild(pickerWrap);
    createColorTrianglePicker(pickerWrap, {
      initialHex: state.paint?.hex || state.activePaint?.hex || '#E8E8E4',
      onChange(hex) {
        state.paint = {
          id: state.paint?.id || 'custom_paint',
          hex,
          finish: state.paint?.finish || 'gloss',
        };
        state.activePaint = state.paint;
        onPaintChange?.(state.paint);
      },
    });
  }

  function setMenuOpen(open) {
    menuOpen = Boolean(open) && Boolean(state.garageOpen);
    if (panel) panel.hidden = !menuOpen;
    if (btnMenu) {
      btnMenu.setAttribute('aria-expanded', String(menuOpen));
      btnMenu.classList.toggle('active', menuOpen);
    }
    if (menuOpen) render();
  }

  function setOpen(open) {
    state.garageOpen = Boolean(open);
    if (btnToggle) btnToggle.setAttribute('aria-expanded', String(state.garageOpen));
    if (btnMenu) btnMenu.hidden = !state.garageOpen;
    // Always keep the customization menu closed when entering (or leaving) the garage.
    setMenuOpen(false);
  }

  if (btnMenu) {
    btnMenu.addEventListener('click', (e) => {
      e.currentTarget.blur();
      setMenuOpen(!menuOpen);
    });
  }

  if (btnClose) {
    btnClose.addEventListener('click', (e) => {
      e.currentTarget.blur();
      setMenuOpen(false);
    });
  }

  return {
    setOpen,
    setMenuOpen,
    isMenuOpen: () => menuOpen,
    toggle() {
      const next = !state.garageOpen;
      setOpen(next);
      onToggle?.(next);
      return next;
    },
    render,
  };
}
