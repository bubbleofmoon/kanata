# GitHub Issues

Record tasks and specs in `bubbleofmoon/kanata`. Check the target with
`gh repo view --json nameWithOwner` before publishing from a fork.

- List open tasks with `gh issue list --state open`.
- Create a task with `gh issue create --title "…" --body "…"`.
- Read the spec with `gh issue view <number> --comments`.
- Use GitHub sub-issues for breakdowns and native blocking relationships for dependencies. When unavailable, use `Part of #<parent>` and `Blocked by #<blocker>` in the body.
- Change state with `gh issue edit <number> --add-label "…" --remove-label "…"`.
- Document the outcome before closing.

**PRs as a request surface: no.**
