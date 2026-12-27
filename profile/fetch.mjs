import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN provided — skipping GraphQL fetch (render.mjs will use existing data or Sample data).');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node { name color }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `${config.username}-profile-cards`,
  },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});

if (!res.ok) {
  const txt = await res.text();
  throw new Error(`GitHub GraphQL error ${res.status}: ${txt}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error(`GitHub GraphQL returned errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data.user;
const repos = user.repositories.nodes;
const stars = repos.reduce((sum, r) => sum + r.stargazerCount, 0);

const langMap = new Map();
for (const r of repos) {
  for (const edge of r.languages.edges) {
    const key = edge.node.name;
    const prev = langMap.get(key) || { name: key, size: 0, color: edge.node.color || '#E1141A' };
    prev.size += edge.size;
    langMap.set(key, prev);
  }
}
const languages = [...langMap.values()].sort((a, b) => b.size - a.size);
const totalLangSize = languages.reduce((s, l) => s + l.size, 0) || 1;
const languagesPct = languages.map(l => ({
  name: l.name,
  color: l.color,
  size: l.size,
  pct: Math.round((l.size / totalLangSize) * 1000) / 10,
}));

const c = user.contributionsCollection;
const out = {
  fetchedAt: new Date().toISOString(),
  isSample: false,
  username: config.username,
  stats: {
    commits: c.totalCommitContributions + c.restrictedContributionsCount,
    prs: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    stars,
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount,
  },
  languages: languagesPct,
  calendar: c.contributionCalendar,
};

const outDir = path.join(__dirname, 'data');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'github.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(`Saved profile/data/github.json for ${config.username} (${out.calendar.totalContributions} contributions).`);
