import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff } from 'react-icons/fi';
import { toast } from 'react-hot-toast';
import Logo from '../../../components/common/Logo';
import { adminAuthService } from '../../../services/authService';

const PHOTO_COLUMNS = [
  ['cook', 'electrician', 'helper-house-help'],
  ['plumber', 'home-helper', 'carpenter'],
  ['salon_women', 'helper-party-helper', 'helper-care-helper']
];

// Slow-drifting wall of service photos. Each column repeats its photos once so the loop is seamless.
const PhotoWall = () => (
  <div className="absolute inset-0 grid grid-cols-3 gap-2 lg:gap-3 overflow-hidden" aria-hidden="true">
    {PHOTO_COLUMNS.map((photos, i) => (
      <div
        key={photos[0]}
        className="admin-photo-drift"
        style={{ animationDuration: `${60 + i * 12}s`, animationDirection: i === 1 ? 'reverse' : 'normal' }}
      >
        {[...photos, ...photos].map((name, n) => (
          <img
            key={`${name}-${n}`}
            src={`/admin_login/${name}.jpg`}
            alt=""
            className="block w-full aspect-square lg:aspect-[3/4] object-cover rounded-xl lg:rounded-2xl mb-2 lg:mb-3"
          />
        ))}
      </div>
    ))}
  </div>
);

// The speed lines from the Zippto logo, enlarged: [x, y, colour]. Each runs off the right edge.
const SPEED_LINES = [
  [120, 0, '#FDB813'],
  [20, 44, '#FFD978'],
  [190, 88, '#FDB813']
];

// Height follows the free space above/below the login card, so the lines never run into it.
const SpeedLines = ({ className }) => (
  <svg
    viewBox="0 0 480 110"
    className={`hidden lg:block absolute pointer-events-none ${className}`}
    style={{ height: 'clamp(0px, calc(50vh - 310px), 110px)' }}
    aria-hidden="true"
  >
    {SPEED_LINES.map(([x, y, colour]) => (
      <rect key={y} x={x} y={y} width={560 - x} height="22" rx="11" fill={colour} />
    ))}
  </svg>
);

const AdminLogin = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);



  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email || !formData.password) {
      toast.error('Please enter both email and password');
      return;
    }

    setIsLoading(true);
    try {
      const response = await adminAuthService.login(formData.email, formData.password, rememberMe);
      if (response.success) {
        setIsLoading(false);
        // Store remember me preference
        if (rememberMe) {
          localStorage.setItem('adminRememberMe', 'true');
        }
        toast.success('Login successful!');
        navigate('/admin/dashboard');
      } else {
        setIsLoading(false);
        toast.error(response.message || 'Login failed'); // Reading file to debug token key mismatch (error)
      }
    } catch (error) {
      setIsLoading(false);
      toast.error(error.response?.data?.message || 'Login failed. Please check your credentials.');
    }
  };

  const inputClass =
    'w-full h-14 pl-12 pr-4 rounded-2xl border-2 border-transparent bg-slate-100 text-base text-slate-900 placeholder-slate-500 transition focus:outline-none focus:bg-white focus:border-[#FDB813] focus:ring-4 focus:ring-[#FDB813]/25';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      {/* Photo wall: banner on phones, side panel on large screens */}
      <aside className="relative h-56 sm:h-72 lg:h-auto lg:w-[56%] shrink-0 overflow-hidden bg-[#071330]">
        <PhotoWall />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071330]/70 to-transparent lg:from-[#071330] lg:via-[#071330]/55 lg:via-45% lg:to-transparent lg:to-80%" />
        <div className="hidden lg:block absolute inset-x-0 bottom-0 p-12 xl:p-16">
          <h2 className="max-w-xl text-5xl xl:text-6xl font-extrabold leading-[1.05] tracking-tight text-white">
            Every home service, <span className="text-[#FDB813]">one control room.</span>
          </h2>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-slate-200">
            Bookings, vendors and payments, all in here.
          </p>
        </div>
      </aside>

      {/* Sign-in form */}
      <main className="relative flex-1 flex justify-center lg:items-center px-6 pb-12 lg:py-12 lg:overflow-hidden lg:bg-[#FFF4D6]">
        <SpeedLines className="right-0 top-6" />
        <SpeedLines className="left-0 bottom-6 rotate-180" />

        <div className="relative w-full max-w-md lg:rounded-[32px] lg:bg-white lg:p-10 lg:shadow-[0_24px_60px_-20px_rgba(7,19,48,0.28)]">
          <Logo className="h-20 w-20 mx-auto -mt-10 lg:mt-0 mb-6 ring-4 ring-white" />

          <h1 className="text-center text-3xl lg:text-4xl font-extrabold tracking-tight text-[#071330]">Welcome back</h1>
          <p className="mt-2 text-center text-base text-slate-600">Log in to the Zippto admin panel.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="admin-email" className="block mb-2 text-sm font-semibold text-slate-700">
                Email or phone number
              </label>
              <div className="relative">
                <FiMail className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-500 pointer-events-none" />
                <input
                  id="admin-email"
                  type="text"
                  name="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={formData.email}
                  onChange={handleInputChange}
                  placeholder="Enter your email or phone number"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block mb-2 text-sm font-semibold text-slate-700">
                Password
              </label>
              <div className="relative">
                <FiLock className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-500 pointer-events-none" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleInputChange}
                  placeholder="Enter your password"
                  className={`${inputClass} pr-12`}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-[#071330] cursor-pointer"
                >
                  {showPassword ? <FiEyeOff className="w-[18px] h-[18px]" /> : <FiEye className="w-[18px] h-[18px]" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2.5 w-fit text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 accent-[#071330] cursor-pointer"
              />
              Remember me
            </label>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-14 flex items-center justify-center gap-2.5 rounded-2xl bg-[#FDB813] hover:bg-[#F0A800] text-[#071330] text-base font-bold transition active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#071330]/30 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading && (
                <span className="w-4 h-4 border-2 border-[#071330]/30 border-t-[#071330] rounded-full animate-spin" />
              )}
              {isLoading ? 'Logging in...' : 'Log in'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

export default AdminLogin;
