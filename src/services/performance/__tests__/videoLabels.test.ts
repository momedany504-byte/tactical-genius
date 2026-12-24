import { describe, expect, it } from 'vitest'
import { drawPlayerLabelSnapshots, labelTextDirection } from '../videoLabels'
import type { PlayerLabelSnapshot } from '../videoLabels'

function fakeCanvasContext() {
  const calls: Array<{ text: string; direction: string; font: string; x: number }> = []
  let direction = 'ltr'
  let font = ''
  const ctx = {
    get direction() { return direction },
    set direction(value: string) { direction = value },
    get font() { return font },
    set font(value: string) { font = value },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    arcTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    clip() {},
    measureText(text: string) { return { width: text.length * 8 } },
    fillText(text: string, x: number) { calls.push({ text, direction, font, x }) },
  } as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

function snapshot(overrides: Partial<PlayerLabelSnapshot> = {}): PlayerLabelSnapshot {
  return {
    left: 0, top: 0, width: 160, height: 30,
    text: '#9 محمد', name: 'محمد', number: '#9',
    mode: 'name-and-number', layoutDirection: 'rtl',
    fontFamily: 'sans-serif', fontSize: 15,
    numberColor: '#111111', numberBackground: '#ffeeaa',
    selected: false, hovered: false,
    ...overrides,
  }
}

describe('exported video player labels', () => {
  it('uses bidi first-strong direction for Arabic and English names', () => {
    expect(labelTextDirection('محمد صلاح')).toBe('rtl')
    expect(labelTextDirection('Ali Hassan')).toBe('ltr')
    expect(labelTextDirection('علي Ali')).toBe('rtl')
    expect(labelTextDirection('Ali علي')).toBe('ltr')
    expect(labelTextDirection('123')).toBe('ltr')
  })

  it('draws RTL name-and-number labels with the number on the right and isolated text directions', () => {
    const { ctx, calls } = fakeCanvasContext()
    drawPlayerLabelSnapshots(ctx, [snapshot()])
    expect(calls.map((call) => call.text)).toEqual(['محمد', '#9'])
    expect(calls[0]?.direction).toBe('rtl')
    expect(calls[1]?.direction).toBe('ltr')
    expect(calls[0]!.x).toBeLessThan(calls[1]!.x)
  })

  it('draws LTR name-and-number labels with the number on the left', () => {
    const { ctx, calls } = fakeCanvasContext()
    drawPlayerLabelSnapshots(ctx, [snapshot({
      text: '#9 Ali Hassan', name: 'Ali Hassan', layoutDirection: 'ltr',
    })])
    expect([...calls].sort((left, right) => left.x - right.x).map((call) => call.text)).toEqual(['#9', 'Ali Hassan'])
    expect(calls.every((call) => call.direction === 'ltr')).toBe(true)
  })

  it('respects Number-only and Name-only label modes', () => {
    const numberOnly = fakeCanvasContext()
    drawPlayerLabelSnapshots(numberOnly.ctx, [snapshot({ mode: 'number', name: '', text: '#9' })])
    expect(numberOnly.calls.map((call) => call.text)).toEqual(['#9'])

    const nameOnly = fakeCanvasContext()
    drawPlayerLabelSnapshots(nameOnly.ctx, [snapshot({
      mode: 'name', number: '', text: 'محمد', layoutDirection: 'ltr',
    })])
    expect(nameOnly.calls.map((call) => call.text)).toEqual(['محمد'])
    expect(nameOnly.calls[0]?.direction).toBe('rtl')
  })
})
