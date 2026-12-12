# Production lab (internal)

Test bench for the methods that will generate the personalised films. It is separate from the site and imports
nothing from `src/`. Research, results and recommendations are in [`docs/LAB.md`](../docs/LAB.md).

```bash
node lab/lab.mjs            # help
node lab/lab.mjs list       # recorded runs
node lab/lab.mjs cost       # cost per finalised order (try --conversion 0.05)
node lab/lab.mjs report     # then open lab/report.html
```

Rules:
- Only credit-free generations, until the owner approves anything else.
- Never use customer photos (`data/`) in the lab.
- Assembled films carry the "LABO · TEST INTERNE" watermark.
