import { Link } from 'react-router-dom';
import { btnClass } from '../components';

function NotFound() { return <div className="page not-found"><div className="not-found-number">404</div><h1>这页走丢了</h1><p>地址可能写错了，或这个页面尚未加入当前的本地版本。</p><Link to="/" className={btnClass('primary', 'md')}>回到概览</Link></div>; }

export default NotFound;
