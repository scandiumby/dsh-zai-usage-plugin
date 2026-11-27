/**
 * Minimal React shim for exercising the browser module in Node.
 * Supports exactly what client.js uses: createElement, Fragment, useId,
 * useRef, useState, useEffect, createPortal, and a text renderer that
 * invokes function components.
 */
import { createRequire } from 'node:module'

export async function installReactShim() {
  const states = []
  const effects = []
  const cleanups = []
  const hooks = {
    createElement(type, props, ...children) {
      return { type, props: { ...(props ?? {}), children } }
    },
    useId: () => 'zu-test-id',
    useRef: (value) => ({ current: value }),
    useState(init) {
      return [states.length > 0 ? states.shift() : init, () => {}]
    },
    useEffect: (fn) => { effects.push(fn) },
    Fragment: 'fragment',
  }
  const ReactDOM = { createPortal: (element) => element }
  const require2 = createRequire(import.meta.url)
  globalThis.window ??= {}
  globalThis.window.addEventListener = () => {}
  globalThis.window.removeEventListener = () => {}
  globalThis.window.__ModuleLoader__ = { load: (module) => { globalThis.__loadedModule = module.factory(require2) } }
  globalThis.document = { body: {}, addEventListener() {}, removeEventListener() {} }

  const Module = await import('node:module')
  const originalLoad = Module.default._load
  Module.default._load = function (request, ...rest) {
    if (request === 'react') return hooks
    if (request === 'react-dom') return ReactDOM
    return originalLoad.call(this, request, ...rest)
  }

  return {
    states,
    effects,
    /** Queue the next `useState` initial values, in call order. */
    queueStates(...values) { states.push(...values) },
    /** Run queued effects; their cleanups are kept for `runCleanups`. */
    runEffects() { for (const effect of effects.splice(0)) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) } },
    /** Run every effect cleanup (timers, listeners) so the process can exit. */
    runCleanups() { for (const cleanup of cleanups.splice(0)) cleanup() },
  }
}

/** Flatten an element tree to text; invokes function components, skips <style>. */
export function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node !== 'object') return String(node)
  if (typeof node.type === 'function') return textOf(node.type(node.props))
  if (node.type === 'style') return ''
  return textOf(node.props.children)
}

/** Collect every element whose `type` is `tag` (deep, through function components). */
export function findAll(node, tag, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const item of node) findAll(item, tag, out); return out }
  if (typeof node.type === 'function') { findAll(node.type(node.props), tag, out); return out }
  if (node.type === tag) out.push(node)
  findAll(node.props.children, tag, out)
  return out
}
