# Valve — Deterministic guard between LLM and tools

Valve is a deterministic boundary layer (the "valve") that sits between a probabilistic LLM agent (Liquid) and its tools (Solid). It evaluates preconditions before any tool execution, enforcing fail-closed safety by default.

See [VALVE.md](VALVE.md) for the Solid/Liquid cartography.
See [config.yaml](config.yaml) for runtime configuration.

## Related

- [S/L Framework Catalogue](https://github.com/OlivierDrogou/sl-framework-catalogue)
- [Article series](https://mcflyresearch.substack.com)
- [CORE](https://github.com/DariuszNewecki/CORE)
