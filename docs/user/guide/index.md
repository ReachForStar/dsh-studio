# Use the Web UI

English | [中文](index.zh.md)

Start the Web UI through the [root README](../../../README.md#run); the command prints its URL. This guide begins after that server is running. The `dsh` process uses its invoking directory as the default filesystem location, but a fresh Web UI has no selected workspace until you add one.

This deployment is Wenshu, a paper workbench. One workspace represents one paper; **New session** creates a session for that paper and opens its paper workbench directly. The left navigation's **Paper workbench** entry opens the same page at any time; its five top tabs are separate sub-interfaces: the reading sub-interface embeds the paper reader, the experiment one renders the harness conversation in place, the writing one embeds the LaTeX panel, the version one embeds the Git panel, and the drawing one embeds the Excalidraw whiteboard. Switching tabs does not unmount them, so an open paper and scroll position stay as they were. The agent shares these stages and the workspace with you.

## Configure a model

Open **Settings → Models**, enter a [DeepSeek API key](https://platform.deepseek.com/), and save it. The model route becomes usable immediately without restarting the server.

The [model configuration guide](./providers.md) covers other providers and custom OpenAI-compatible endpoints.

## Choose a workspace

Click **Choose workspace**, add the project directory where you started `dsh`, and select it. The session composer remains unavailable until a workspace is selected.

## Run a task

Start a session and send:

> Summarize this repository and identify its main packages.

The agent can read and edit workspace files, run commands, delegate work, and maintain a plan. The Web UI asks before operations that require approval under the active permission policy.

## Continue

- [Configure models](./providers.md)
- [Send messages between Sessions](../session-control.md)
- [Use the Python SDK](./python-sdk.md)
- [Publish the Web UI behind a reverse proxy](./public-deployments.md)
- [Uninstall DSH Desktop](./desktop-uninstall-cleanup.md)
- [Use other CLI modes](../../../apps/cli/README.md)
- [Develop a plugin](../develop/basic/index.md)
