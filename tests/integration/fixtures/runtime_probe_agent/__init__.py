"""Installed agent exercised by AgentDb's packaged Runtime recovery proof."""

from __future__ import annotations

from cogit_agent_sdk.resident import CogitAgent


class RuntimeProbeAgent(CogitAgent):
    def handle_run(self, request, context, handle):
        return {"instruction": request.instruction, "answer": 42}
