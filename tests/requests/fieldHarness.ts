import { mock } from "node:test";
import * as React from "react";

/**
 * A tiny stand-in for React's state hooks, so a form box can be rendered, re-rendered with new props, typed into and clicked without a
 * DOM (none is installed). Call installFieldHarness() BEFORE importing the component: its `useState` / `useId` then come from here, while
 * JSX still builds real React elements. Render-phase state updates re-run the component like React does.
 */

type Element = React.ReactElement<Record<string, unknown>>;

let slots: unknown[] = [];
let cursor = 0;
let changed = false;

function useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
  const slot = cursor++;
  if (!(slot in slots)) slots[slot] = typeof initial === "function" ? (initial as () => T)() : initial;
  const set = (next: T | ((prev: T) => T)) => {
    const value = typeof next === "function" ? (next as (prev: T) => T)(slots[slot] as T) : next;
    if (!Object.is(value, slots[slot])) {
      slots[slot] = value;
      changed = true;
    }
  };
  return [slots[slot] as T, set];
}

export function installFieldHarness(): void {
  (globalThis as { React?: typeof React }).React = React;
  mock.module("react", { namedExports: { useState, useId: () => ":field:" } });
}

/** A fresh mount: forgets the previous component's state. */
export function resetHarness(): void {
  slots = [];
}

/** Renders until the state settles (React's render-phase update loop), and returns the element tree. */
export function render<P>(component: (props: P) => React.ReactNode, props: P): Element {
  for (let pass = 0; pass < 25; pass++) {
    cursor = 0;
    changed = false;
    const tree = component(props) as Element;
    if (!changed) return tree;
  }
  throw new Error("Too many re-renders");
}

const childrenOf = (node: unknown): unknown[] => {
  if (Array.isArray(node)) return node.flatMap(childrenOf);
  if (node && typeof node === "object" && "props" in node) return [node];
  return [];
};

/** Every element in the tree, depth first. */
export function all(tree: Element): Element[] {
  const out: Element[] = [tree];
  for (const child of childrenOf(tree.props.children)) out.push(...all(child as Element));
  return out;
}

export const find = (tree: Element, type: string, where: (props: Record<string, unknown>) => boolean = () => true): Element | undefined =>
  all(tree).find((el) => el.type === type && where(el.props));

/** The text inside an element (strings and numbers only). */
export function textOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as Element).props.children);
  return "";
}

/** Lets pending promises (a stubbed save) settle. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
