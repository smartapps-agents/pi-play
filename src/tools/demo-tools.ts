/**
 * Demo Tools — simple tools to showcase the harness
 *
 * DOMAIN FILE — Replace or extend for each new tenant/deployment.
 *
 * Each function returns a ToolDefinition conforming to the harness interface.
 * These are demo/generic tools. For a real deployment, create domain-specific
 * tool files (e.g. src/tools/patient-lookup.ts) and register them in
 * tool-factories.ts.
 */

import type { ToolDefinition } from "../harness/types.js";

export function createDateTimeTool(): ToolDefinition {
  return {
    name: "datetime",
    description: "Get the current date and time in any timezone",
    parameters: [
      {
        name: "timezone",
        type: "string",
        description: "IANA timezone (e.g. 'Asia/Kuala_Lumpur', 'UTC'). Defaults to local timezone.",
        required: false,
      },
    ],
    execute: async (args) => {
      const tz = (args.timezone as string) || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const now = new Date();
      const formatted = now.toLocaleString("en-US", {
        timeZone: tz,
        dateStyle: "full",
        timeStyle: "long",
      });
      return { success: true, data: { datetime: formatted, timezone: tz, iso: now.toISOString() } };
    },
  };
}

export function createCalculatorTool(): ToolDefinition {
  return {
    name: "calculator",
    description: "Evaluate a mathematical expression safely",
    parameters: [
      {
        name: "expression",
        type: "string",
        description: "Mathematical expression to evaluate (e.g. '2 + 3 * 4', 'Math.sqrt(144)')",
        required: true,
      },
    ],
    execute: async (args) => {
      const expr = args.expression as string;
      // Only allow safe math operations
      if (!/^[\d\s+\-*/().,%^]+$|^Math\.\w+\([\d.,\s]+\)$/.test(expr)) {
        return { success: false, data: null, error: "Invalid expression. Only numbers and basic math operators allowed." };
      }
      try {
        const result = Function(`"use strict"; return (${expr})`)();
        return { success: true, data: { expression: expr, result } };
      } catch (e) {
        return { success: false, data: null, error: `Evaluation error: ${(e as Error).message}` };
      }
    },
  };
}

export function createNotesTool(): ToolDefinition {
  const notes: Map<string, string> = new Map();

  return {
    name: "notes",
    description: "Save, retrieve, or list short notes. Notes persist for the duration of the session.",
    parameters: [
      {
        name: "action",
        type: "string",
        description: "Action to perform: 'save', 'get', 'list', or 'delete'",
        required: true,
      },
      {
        name: "title",
        type: "string",
        description: "Title/key for the note (required for save, get, delete)",
        required: false,
      },
      {
        name: "content",
        type: "string",
        description: "Content of the note (required for save)",
        required: false,
      },
    ],
    execute: async (args) => {
      const action = args.action as string;
      const title = args.title as string;
      const content = args.content as string;

      switch (action) {
        case "save":
          if (!title || !content) return { success: false, data: null, error: "Both title and content required" };
          notes.set(title, content);
          return { success: true, data: { saved: title, totalNotes: notes.size } };

        case "get":
          if (!title) return { success: false, data: null, error: "Title required" };
          const note = notes.get(title);
          if (!note) return { success: false, data: null, error: `Note "${title}" not found` };
          return { success: true, data: { title, content: note } };

        case "list":
          return { success: true, data: { notes: [...notes.keys()], count: notes.size } };

        case "delete":
          if (!title) return { success: false, data: null, error: "Title required" };
          const deleted = notes.delete(title);
          return { success: true, data: { deleted: title, found: deleted } };

        default:
          return { success: false, data: null, error: `Unknown action: ${action}` };
      }
    },
  };
}

