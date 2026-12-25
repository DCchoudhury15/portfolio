import "./first-letters.css";
import Nav from "@/components/Nav";
import NightSky from "@/components/NightSky";
import OwlTree from "@/components/OwlTree";
import HeroPainting, { PHOTO } from "@/components/Hero";
import RocksEnd from "@/components/RocksEnd";
import Sleeve from "@/components/Sleeve";
import TopArtists from "@/components/TopArtists";
import CopyEmail from "@/components/CopyEmail";
import Socials, { Icon } from "@/components/Socials";
import { about, gsoc, mergedPrsUrl, profile, projects, rig } from "@/lib/content";
import { contributions } from "@/lib/contributions";
import VisitorCount from "@/components/VisitorCount";
import CoffeeLink from "@/components/CoffeeLink";
import NextVisit from "@/components/NextVisit";
import { LIGHT } from "@/lib/lightPictures";

const ext = { target: "_blank", rel: "noopener" } as const;

// Rebuild the page at most once an hour, so newly merged pull requests show up by themselves.
export const revalidate = 3600;

export default async function Home() {
  const { sessions, total, also } = await contributions();
  return (
    <>
      <NightSky />
      <OwlTree />
      <NextVisit />
      <Nav />

      <header className="hero" id="top">
        <HeroPainting />
        <div className="wrap">
          <picture style={{ display: "contents" }}>
            <source type="image/avif" srcSet={PHOTO.srcSet} sizes={PHOTO.sizes} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="hero-photo" src="/me.webp" alt="Divyanshu Choudhury" width={720} height={758} fetchPriority="high" />
          </picture>
          <div className="kicker ui">
            <b>{profile.role}</b>
            <a className="place" href={profile.locationMap} {...ext} title="Jabalpur on Google Maps">{profile.location}</a>
          </div>
          <h1>
            Divyanshu<br />
            <em>Choudhury</em>
          </h1>
          <p className="lede">
            I&apos;m a computer science student and open-source contributor. I work with Linux, Docker,
            Kubernetes, CI/CD and observability tools, and I&apos;m interested in DevOps, distributed systems and
            backend infrastructure.
          </p>
          <div className="cta">
            <a className="btn primary" href="#work">See the work</a>
            <a className="btn ghost" href="#contact">Get in touch</a>
          </div>
        </div>
      </header>
      <style dangerouslySetInnerHTML={{ __html: LIGHT }} />

      <main>
        <section className="block wrap" id="about" aria-labelledby="about-h">
          <div className="head">
            <div><span className="side">Introduction</span><h2 id="about-h">About me</h2></div>
          </div>
          <div className="notes">
            <div className="prose">{about.map((p) => <p key={p.slice(0, 24)}>{p}</p>)}</div>
            <dl className="ledger">
              <div><dt>Live projects</dt><dd><b>{projects.length}</b> · <a className="soft" href="#work">take a look</a></dd></div>
              <div><dt>GSoC 2026</dt><dd>INCF / EBRAINS · <a className="soft" href="#experience">what I did</a></dd></div>
              <div><dt>LeetCode</dt><dd><b>1736</b> rating · <a className="soft" href={profile.codolio} {...ext}>stats ↗</a></dd></div>
            </dl>
          </div>
        </section>

        <section className="block wrap" id="work" aria-labelledby="work-h">
          <div className="head">
            <div><span className="side">Projects</span><h2 id="work-h">Things I built</h2></div>
          </div>
          <div className="records">
            {projects.map((p) => (
              <article className="record" key={p.id}>
                <Sleeve id={p.id} cat={p.cat} year={p.year} title={p.title} />
                <div className="info">
                  <span className="no">{p.no}</span>
                  <h3>{p.title}</h3>
                  <p className="hook">{p.hook}</p>
                  <p className="desc">{p.desc}</p>
                  <ul className="stack">{p.stack.map((s) => <li key={s}>{s}</li>)}</ul>
                  <div className="links">
                    {p.links.map((l) => <a key={l.href} href={l.href} {...ext}>{l.label} ↗</a>)}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="block wrap" id="experience" aria-labelledby="exp-h">
          <div className="head">
            <div><span className="side">Experience</span><h2 id="exp-h">Where I&apos;ve worked</h2></div>
            <p>
              A summer inside a scientific computing platform, and code merged into some of the most widely used
              open-source projects there are.
            </p>
          </div>
          <div className="gsoc">
            <div>
              <div className="role ui">{gsoc.role}</div>
              <h3>{gsoc.org}</h3>
              <p>{gsoc.summary}</p>
              <div className="links gsoc-links">
                {gsoc.links.map((l) => <a key={l.href} href={l.href} {...ext}>{l.label} ↗</a>)}
              </div>
            </div>
            <ol>
              {gsoc.milestones.map((m) => (
                <li key={m.title}><div><b>{m.title}</b><span>{m.detail}</span></div></li>
              ))}
            </ol>
          </div>

          <div className="sessions-title">
            <h3>Open-source contributions · merged upstream</h3>
            <a className="all-prs" href={mergedPrsUrl} {...ext}>{total} merged PRs in all ↗</a>
            <span className="swipe" aria-hidden="true">Swipe →</span>
          </div>
          <div className="sessions">
            {sessions.map((s) => (
              <article className="session" key={s.name}>
                <header><h4>{s.name}</h4><span className="count">{s.total} merged</span></header>
                <span className="lang">{s.lang}</span>
                <ul>
                  {s.prs.map((pr) => (
                    <li key={pr.repo + pr.n}>
                      <a href={`https://github.com/${pr.repo}/pull/${pr.n}`} {...ext}>
                        {pr.title}
                        <small>#{pr.n} · {pr.date}</small>
                      </a>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          {also && <p className="also">Also contributed to {also}.</p>}
        </section>

        <section className="block wrap" id="rig" aria-labelledby="rig-h">
          <div className="head">
            <div><span className="side">Skills</span><h2 id="rig-h">What I work with</h2></div>
            <p>Most at home in systems code: observability, packaging, build systems and the infrastructure underneath.</p>
          </div>
          <div className="rig">
            {rig.map((r) => <div key={r.group}><h3>{r.group}</h3><p>{r.items}</p></div>)}
          </div>
        </section>


        <section className="contact wrap" id="contact" aria-labelledby="contact-h">
          <span className="side">Contact</span>
          <h2 id="contact-h">Let&apos;s work <em>together</em></h2>
          <p>I graduate in 2027 and I&apos;m open to internships, open-source collaboration, or a good systems problem. My inbox is open.</p>
          <div className="mails">
            <CopyEmail email={profile.email} />
            <CopyEmail email={profile.email2} />
          </div>
          <Socials />
        </section>

        <section className="listening wrap" id="listening" aria-labelledby="listening-h">
          <span className="side">Outside of work</span>
          <h2 id="listening-h">Who I&apos;m listening to nowadays</h2>
          <span className="swipe" aria-hidden="true">Swipe →</span>
          <TopArtists />
          {profile.spotifyBlend && (
            <div className="blend">
              <a className="btn ghost" href={profile.spotifyBlend} target="_blank" rel="noopener noreferrer">
                <Icon name="spotify" /> Make a Blend with me
              </a>
              <p>Opens Spotify and mixes your taste with mine into one shared playlist.</p>
            </div>
          )}
        </section>

        <p className="sky-note wrap">The stars behind this page are the real sky over Jabalpur on the night I was born.</p>
        {/* In the same column as the rest of the page, which leaves room for the tree on the right. */}
        <div className="wrap"><CoffeeLink /><VisitorCount /></div>
        <RocksEnd />
      </main>
    </>
  );
}
