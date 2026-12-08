import React, { useState, useEffect } from 'react';
import { FiShield } from 'react-icons/fi';

// Previews a vendor document. Images render inline; PDFs / anything the browser can't draw
// fall back to an "Open document" tile so the admin can always reach the file.
const isPdfUrl = (url = '') => /^data:application\/pdf/i.test(url) || /\.pdf(\?|#|$)/i.test(url);

const DocPreview = ({ url, alt, heightClass = 'h-40' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (isPdfUrl(url) || failed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={`w-full ${heightClass} bg-blue-50 border border-blue-200 rounded-lg flex flex-col items-center justify-center gap-1 text-blue-700 hover:bg-blue-100 transition-colors`}
      >
        <FiShield className="w-6 h-6" />
        <span className="text-xs font-semibold">Open document</span>
      </a>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      onError={() => setFailed(true)}
      className={`w-full ${heightClass} object-cover rounded-lg border border-gray-200`}
    />
  );
};

export default DocPreview;
