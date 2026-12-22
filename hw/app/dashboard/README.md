# Live dashboard

On the rented machine, start the read-only feed before training (the orchestrator does not expose it publicly):

```bash
cd ~/hw/app
nohup python3 dashboard/feed.py > ~/hw/dashboard-feed.log 2>&1 < /dev/null &
```

On Windows Git Bash, start the SSH tunnel and the local dashboard in separate terminals:

```bash
ssh -N -L 18765:127.0.0.1:8765 <ssh-alias-or-user@host>
python dashboard/server.py
```

Install the Playwright Python package and Chromium once on the Windows host. Keep the Vast.ai browser storage state in a private local file; never copy it into this repository. Then capture throughout each phase in its own terminal (Ctrl+C when that phase ends):

```bash
python dashboard/capture.py --phase train --storage-state /c/private/vast-state.json --ssh-target <ssh-alias>
python dashboard/capture.py --phase eval --storage-state /c/private/vast-state.json --ssh-target <ssh-alias>
```

The capture loop refreshes the authenticated Vast Instances page, blurs text that resembles an email, balance, token, or API key, posts its screenshot to the dashboard, takes a 1280×720 JPEG at quality 70 (reducing quality only if needed to stay under 150 KB), and immediately copies it to the rented host. The local server listens on `127.0.0.1:8766`; the remote feed listens only on `127.0.0.1:8765` and is accessed through the SSH tunnel.

The renter orchestration expects `C1_COMMAND` to name the existing local-web integration command, plus `EVIDENCE_REPO` pointing at the recorder checkout on the rented machine. The current repository has no C1 integration client or web callback setup, so configure that command and a reverse SSH tunnel before running the full unattended sequence.
