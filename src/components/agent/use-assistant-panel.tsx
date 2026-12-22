"use client";

import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { useDashboardState } from "@/app/(dashboard)/dashboard-state";
import { useAssistantAvailability } from "@/app/(dashboard)/use-assistant-availability";
import { AgentPanel } from "./agent-panel";
import type { AgentDraftPrompt, AgentPanelContext } from "./types";

/**
 * Header button that opens and closes the AI assistant. The state is passed in: every `useDashboardState` call keeps
 * its own copy, so the button must share the one that drives the panel.
 */
export function AssistantButton({ open: _open, onToggle: _onToggle }: { open: boolean; onToggle: () => void }) {
	// SoftART Email fork: no AI assistant button in any header (core or plugin).
	return null;
}

/** Header button and side panel of the AI assistant, for layouts to place. */
export function useAssistantPanel(panelClassName?: string, context?: AgentPanelContext) {
	const { assistantOpen, setAssistantOpen, assistantFullSize, setAssistantFullSize } = useDashboardState();
	const [draftPrompt, setDraftPrompt] = useState<AgentDraftPrompt>();
	const enabled = useAssistantAvailability();
	const visible = enabled === true && assistantOpen;
	const covering = visible && assistantFullSize;

	useEffect(() => {
		if (enabled === false && (assistantOpen || assistantFullSize)) {
			setAssistantOpen(false);
			setAssistantFullSize(false);
		}
	}, [enabled, assistantOpen, assistantFullSize, setAssistantOpen, setAssistantFullSize]);

	const openWithPrompt = useCallback((text: string) => {
		if (enabled !== true) return;
		setDraftPrompt({ text });
		setAssistantFullSize(false);
		setAssistantOpen(true);
	}, [enabled, setAssistantFullSize, setAssistantOpen]);

	const exitFullSize = useCallback(() => setAssistantFullSize(false), [setAssistantFullSize]);
	const button = null;

	const panel = (
		<aside className={clsx("min-h-0 min-w-0 shrink-0 overflow-hidden transition-[width] duration-300 ease-in-out motion-reduce:transition-none max-md:p-0", visible ? ["pr-2 pb-2", assistantFullSize ? "pl-0" : "pl-4"] : "p-0", !visible && "opacity-0", panelClassName)} style={{ width: visible ? assistantFullSize ? "100%" : "min(390px, 100%)" : "0px" }} aria-hidden={!visible} inert={!visible}>
			{enabled && <AgentPanel open={visible} fullSize={assistantFullSize} onToggleFullSize={() => setAssistantFullSize((current) => !current)} onClose={() => { setAssistantOpen(false); setAssistantFullSize(false); }} context={context} draftPrompt={draftPrompt} />}
		</aside>
	);

	return { button, panel, enabled, visible, covering, openWithPrompt, exitFullSize };
}
