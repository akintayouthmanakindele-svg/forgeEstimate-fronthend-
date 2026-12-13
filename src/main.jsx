import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'

// Shows the real error on screen instead of a blank page, so a phone failure can be read and fixed.
class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err){ return { err }; }
  componentDidCatch(err, info){ try{ console.error('[ForgeEstimate crash]', err, info); }catch(e){} }
  render(){
    if(!this.state.err) return this.props.children;
    const msg = String((this.state.err && (this.state.err.stack || this.state.err.message)) || this.state.err).slice(0, 900);
    return (
      <div style={{minHeight:'100vh',background:'#091510',color:'#fff',padding:20,fontFamily:'sans-serif'}}>
        <h2 style={{color:'#10b981',margin:'0 0 8px'}}>Something went wrong</h2>
        <p style={{opacity:.7,fontSize:13,margin:'0 0 14px'}}>Tap Reload. If it happens again, send a screenshot of this screen to support.</p>
        <button
          onClick={()=>{ try{ if(window.caches) caches.keys().then(ks=>ks.forEach(k=>caches.delete(k))); }catch(e){} location.reload(); }}
          style={{padding:'12px 22px',borderRadius:10,border:'none',background:'#10b981',color:'#000',fontWeight:900,fontSize:14}}>Reload</button>
        <pre style={{marginTop:16,padding:12,borderRadius:10,background:'rgba(255,255,255,0.05)',fontSize:10,whiteSpace:'pre-wrap',wordBreak:'break-word',opacity:.6}}>{msg}</pre>
      </div>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>)
