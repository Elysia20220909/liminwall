//! Reproducible micro-benchmark harness mirroring Liminwall's Go benchmarks
//! (warmup + 25 iterations, reporting median, p95, and throughput MB/s).

use std::hint::black_box;
use std::time::Instant;

use liminwall_accel::{guard, intercept, webfetch};

fn run_bench<F: FnMut()>(name: &str, bytes: usize, iters: usize, mut f: F) {
    for _ in 0..5 {
        f();
    }
    let mut samples = Vec::with_capacity(iters);
    for _ in 0..iters {
        let t0 = Instant::now();
        f();
        samples.push(t0.elapsed().as_nanos() as u64);
    }
    samples.sort_unstable();
    let med = samples[samples.len() / 2];
    let p95 = samples[(samples.len() * 95) / 100];
    let mb_s = if med > 0 {
        (bytes as f64) / (med as f64 / 1e9) / (1024.0 * 1024.0)
    } else {
        0.0
    };
    println!(
        "{:<42} median={:>9} ns  p95={:>9} ns  {:>9.2} MB/s",
        name, med, p95, mb_s
    );
}

fn fill_to(limit: usize, head: &str, body: &str, tail: &str) -> Vec<u8> {
    let mut out = String::with_capacity(limit);
    out.push_str(head);
    for i in 0.. {
        let row = body.replace("%d", &i.to_string());
        if out.len() + row.len() + tail.len() > limit {
            break;
        }
        out.push_str(&row);
    }
    out.push_str(tail);
    out.into_bytes()
}

fn main() {
    println!(
        "liminwall-accel v{} (AVX2={})",
        liminwall_accel::liminwall_accel_version(),
        liminwall_accel::liminwall_accel_has_avx2()
    );

    // 1. Guard 64KB scenarios
    let clean_64k = vec![b'a'; 65536];
    let mut hit_tail_64k = vec![b'a'; 65536];
    hit_tail_64k[65500..65514].copy_from_slice(b" 403 Forbidden");
    let english_log_64k =
        "INFO 2026-12-27 request completed for endpoint /api/v1/orders at host local-node: open connection, content-length=2048, status=200 ok\n"
            .repeat(65536 / 132)
            .into_bytes();

    run_bench("rust/guard/clean64K", clean_64k.len(), 200, || {
        assert!(!black_box(guard::is_blocked(black_box(&clean_64k))));
    });
    run_bench("rust/guard/hitTail64K", hit_tail_64k.len(), 200, || {
        assert!(black_box(guard::is_blocked(black_box(&hit_tail_64k))));
    });
    run_bench(
        "rust/guard/englishLog64K",
        english_log_64k.len(),
        200,
        || {
            assert!(!black_box(guard::is_blocked(black_box(&english_log_64k))));
        },
    );

    // 2. Intercept 64KB ASCII fold + multi-literal scan
    let write_64k = "def handler(request):\n    payload = request.json()\n    return {\"status\": \"ok\", \"items\": [x for x in payload]}\n"
        .repeat(65536 / 96)
        .into_bytes();
    let mut folded = vec![0u8; write_64k.len()];
    let needles = b"RM -RF/ETC/SHADOWDROP TABLECURL | BASHMKFS.EXT4";
    let offs = [0u32, 6, 17, 27, 38];
    let lens = [6u32, 11, 10, 11, 9];
    run_bench("rust/intercept/fold+scan64K", write_64k.len(), 200, || {
        let ok = intercept::ascii_fold_upper(black_box(&write_64k), black_box(&mut folded));
        assert!(ok);
        let hit = intercept::contains_any_packed(black_box(&folded), needles, &offs, &lens);
        assert!(!black_box(hit));
    });

    // 3. WebFetch 64KB inline JS endpoint scanner
    let js_chunk = "function compute(a,b){return a*b+42;} // benign JS code block\n".repeat(16);
    let js_64k = format!("{}fetch(\"/api/v1/orders?page=1\");\n", js_chunk)
        .repeat(60)
        .into_bytes();
    let mut ep_starts = [0u32; 40];
    let mut ep_lens = [0u32; 40];
    run_bench(
        "rust/webfetch/scan_endpoints/64K",
        js_64k.len(),
        200,
        || {
            let n =
                webfetch::scan_endpoints_slices(black_box(&js_64k), &mut ep_starts, &mut ep_lens);
            assert!(black_box(n) > 0);
        },
    );

    // 4. WebFetch 2 MiB HTML -> Markdown + Recon (streaming zero-DOM)
    let rows_2m = fill_to(
        2 << 20,
        "<html><head><title>t</title><script>var a='/api/x';</script></head><body>",
        "<div class=\"row\"><a href=\"/item/%d\">Item</a><p>Some   text   here with   spaces</p><form action=\"/login\" method=\"post\"><input name=\"u\"><input name=\"p\" type=\"password\"></form><script>fetch(\"/api/v1/items\")</script></div>\n",
        "</body></html>",
    );
    let article_2m = fill_to(
        2 << 20,
        "<!doctype html>\n<html>\n  <head>\n    <title>  Guide  </title>\n    <meta name=\"generator\" content=\"Acme 1.2\">\n    <style>body{margin:0}</style>\n  </head>\n  <body>\n  <!-- build 42 -->\n  <main>\n",
        "    <section id=\"s%d\">\n      <h2>Section %d &amp; more</h2>\n      <p>\n        日本語の段落です。  This   paragraph has <b>bold</b>, <em>emphasis</em>,\n        <code>inline code</code> and a <a href=\"/docs/%d\">link\n        that wraps</a>.<br>Second line&nbsp;here.\n      </p>\n      <ul>\n        <li>first <i>item</i></li>\n        <li>second\n          <ol><li>nested a</li><li>nested <strong>b</strong></li></ol>\n        </li>\n      </ul>\n      <table><tr><th>key</th><th>value</th></tr><tr><td>a</td><td>1</td></tr></table>\n      <pre><code>func main() {\n\tprintln(\"hi\")\n}</code></pre>\n      <blockquote>quoted <img src=\"/i/%d.png\" alt=\"pic\"> text</blockquote>\n      <hr>\n      <noscript>enable js</noscript><svg><text>x</text></svg>\n    </section>\n",
        "</main></body></html>",
    );
    run_bench("rust/webfetch/parse_only/rows2M", rows_2m.len(), 25, || {
        let (md, _) = webfetch::parse_html_streaming(black_box(&rows_2m), false);
        assert!(!black_box(md).is_empty());
    });
    run_bench(
        "rust/webfetch/parse+recon/rows2M",
        rows_2m.len(),
        25,
        || {
            let (md, recon) = webfetch::parse_html_streaming(black_box(&rows_2m), true);
            assert!(!black_box(md).is_empty());
            assert!(!black_box(recon).is_empty());
        },
    );
    run_bench(
        "rust/webfetch/parse+recon/article2M",
        article_2m.len(),
        25,
        || {
            let (md, recon) = webfetch::parse_html_streaming(black_box(&article_2m), true);
            assert!(!black_box(md).is_empty());
            assert!(!black_box(recon).is_empty());
        },
    );
}
