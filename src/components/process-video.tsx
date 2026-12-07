/** Shows the Studio's "process video" banner: YouTube links become a privacy-friendly embed, other links a video file. */
export function ProcessVideo({ url, title }: { url: string; title: string }) {
  const youtube = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (youtube) {
    return <div className="process-video"><iframe src={`https://www.youtube-nocookie.com/embed/${youtube[1]}?rel=0`} title={title} loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen /></div>;
  }
  if (/^https:\/\/.+\.(mp4|webm)(\?.*)?$/i.test(url)) return <div className="process-video"><video src={url} controls preload="none" playsInline aria-label={title} /></div>;
  return null;
}
