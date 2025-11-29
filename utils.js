/**
 * 工具函数库
 */

/**
 * 压缩图片
 * @param {File} file - 图片文件
 * @param {Object} options - 压缩选项 {quality, maxWidth, maxHeight}
 * @returns {Promise<string>} Base64 字符串
 */
async function compressImage(file, options = {}) {
    const { quality = 0.8, maxWidth = 800, maxHeight = 800 } = options;

    if (file.type === 'image/gif') {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
        });
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onerror = reject;
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onerror = reject;
            img.onload = () => {
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > maxWidth) {
                        height = Math.round(height * (maxWidth / width));
                        width = maxWidth;
                    }
                } else {
                    if (height > maxHeight) {
                        width = Math.round(width * (maxHeight / height));
                        height = maxHeight;
                    }
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');

                if (file.type === 'image/png') {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, width, height);
                }

                ctx.drawImage(img, 0, 0, width, height);
                const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve(compressedDataUrl);
            };
        };
    });
}

/**
 * 获取随机 API 密钥（如果是逗号分隔的多个密钥）
 */
function getRandomValue(str) {
    if (str && str.includes(',')) {
        const arr = str.split(',').map(item => item.trim());
        const randomIndex = Math.floor(Math.random() * arr.length);
        return arr[randomIndex];
    }
    return str;
}

/**
 * 数字补零
 */
function pad(num) {
    return num.toString().padStart(2, '0');
}

/**
 * 格式化字节大小
 */
function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * 格式化时间差
 */
function formatTimeGap(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `${days}天${hours % 24}小时`;
    if (hours > 0) return `${hours}小时${minutes % 60}分钟`;
    if (minutes > 0) return `${minutes}分钟`;
    return `${seconds}秒`;
}

/**
 * 格式化时间戳 YYYY-MM-DD HH:MM:SS
 */
function getFormattedTimestamp(date) {
    const Y = date.getFullYear();
    const M = String(date.getMonth() + 1).padStart(2, '0');
    const D = String(date.getDate()).padStart(2, '0');
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    return `${Y}-${M}-${D} ${h}:${m}:${s}`;
}

/**
 * 将技术错误转换为友好提示
 */
function getFriendlyErrorMessage(error) {
    if (error.name === 'AbortError') return '请求超时，请稍后重试。';
    if (error instanceof SyntaxError) return '数据格式错误，建议点击“重回”重试。';
    
    if (error.response) {
        const status = error.response.status;
        switch (status) {
            case 429: return '请求过于频繁，请稍后。';
            case 504: return '服务器繁忙，请稍后。';
            case 500: return '服务器内部错误。';
            case 401: return 'API密钥错误或过期。';
            case 404: return 'API地址无效。';
            default: return `服务器错误 (代码: ${status})`;
        }
    }
    
    if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        return '网络连接失败，请检查网络设置。';
    }
    
    return `发生未知错误：${error.message}`;
}

/**
 * 统一处理并显示 API 错误
 */
function showApiError(error) {
    console.error("API Error Detected:", error);
    if (window.showToast) {
        window.showToast(getFriendlyErrorMessage(error));
    }
}