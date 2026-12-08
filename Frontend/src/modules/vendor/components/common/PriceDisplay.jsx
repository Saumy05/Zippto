import React from 'react';

const PriceDisplay = ({ amount, currency = '₹', size = 'md', showDecimals = false }) => {
  const formattedAmount = showDecimals
    ? amount.toFixed(2)
    : Math.round(amount).toLocaleString('en-IN');

  const sizeClasses = {
    sm: 'text-sm',
    md: 'text-sm',
    lg: 'text-base',
    xl: 'text-lg',
    '2xl': 'text-xl',
    '3xl': 'text-2xl',
  };

  return (
    <span className={`font-bold ${sizeClasses[size]}`}>
      {currency} {formattedAmount}
    </span>
  );
};

export default PriceDisplay;

