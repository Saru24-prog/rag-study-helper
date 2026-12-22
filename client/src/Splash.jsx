import { useEffect, useState } from 'react';

export default function Splash({ onFinish }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setLeaving(true), 2200);   // start fade-out
    const t2 = setTimeout(() => onFinish(), 2800);          // remove splash
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onFinish]);

  return (
    <div className={`splash ${leaving ? 'leaving' : ''}`}>
      <div className="splash-logo">
        <span className="book">📚</span>
        <span className="spark">✨</span>
      </div>
      <h1 className="splash-title">Study Helper</h1>
      <p className="splash-tagline">Ask your lecture notes anything</p>
      <p className="splash-langs">English · தமிழ் · සිංහල</p>
      <div className="splash-loader"><div /></div>
    </div>
  );
}