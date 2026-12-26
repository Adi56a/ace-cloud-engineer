# Getting Started with ACE

ACE checks an app built with AI before you launch it, explains what could go wrong, fixes some of it, and can put the app live in your own AWS account. Everything runs on your computer.

## 1. Install

**Desktop app (easiest).** Download the file for your system from the [releases page](https://github.com/Adi56a/ace-cloud-engineer/releases). If the page is empty, the first beta is not published yet; use "From source" below.

The beta is not signed with a paid certificate, so your system warns you the first time:

- **Windows:** choose "More info", then "Run anyway".
- **macOS:** right-click the app and choose Open. If that is refused, go to System Settings → Privacy & Security → Open Anyway.
- **Linux:** make the AppImage executable: `chmod +x ACE*.AppImage`.

**From source.** Needs Node.js 22+ and git:

```sh
git clone https://github.com/Adi56a/ace-cloud-engineer
cd ace-cloud-engineer
corepack enable pnpm
pnpm install
pnpm build
node packages/cli/dist/index.js ui
```

## 2. Check your app

1. Click **Try a sample app** to look around safely, or add your own: drop its folder on the window, or choose **From GitHub**.
2. Read the score. 90 or more means "Ready to launch". A critical issue keeps the score at 59 or lower.
3. Open an issue to see why it matters and how to fix it.
4. **Fix automatically** shows the exact change first. Nothing is written until you confirm.
5. Tick **Also check packages** to look for known security holes. Only package names and versions are sent, to osv.dev.

ACE finds known patterns. A high score is not a guarantee, and it can be wrong. To silence one finding, write `// ace-ignore ACE-XXX-000 reason` on the line above it.

## 3. Go live (optional)

The **Go live** tab leads you through six steps. You need an AWS account, a GitHub repository, and three free tools: AWS CLI, GitHub CLI and OpenTofu. The first step lists everything that will be created and what it costs per month. Small apps usually stay in the AWS free tier, but your AWS bill is what counts.

To remove the app again, run `ace destroy` in its folder.

## 4. Tell us what happened

Please [open an issue](https://github.com/Adi56a/ace-cloud-engineer/issues). The most useful answers:

- Which finding was real, and which was wrong?
- Where did you get stuck?
- What did you expect ACE to do that it did not?

Do not paste secrets or private code into an issue; issues are public.
