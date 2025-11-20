

/*example vnode that gets passed to the render(vnode, container) function:
h("div", { className: "container", id: "main", onClick: () => alert("clicked"), disabled: true }, "Hello World", 
    h("button", { className: "btn", onMouseEnter: () => console.log("hover") }, "Click me")
)

const vnode = {
  type: "div",
  props: {
    className: "container",
    id: "main",
    onClick: () => alert("clicked"),
    disabled: true
  },
  children: [
    "Hello World",
    {
      type: "button",
      props: {
        className: "btn",
        onMouseEnter: () => console.log("hover")
      },
      children: ["Click me"]
    }
  ]
}
*/ 

// ...children creates an array of children

// hyperscript helper for creating virtual DOM nodes
export function h(type, props = {}, ...children) {
    // Input validation
    if (!type || (typeof type !== 'string' && typeof type !== 'function')) {
        throw new Error('h(): type must be a non-empty string or function');
    }
    
    if (props !== null && typeof props !== 'object') {
        throw new Error('h(): props must be an object or null');
    }
    
    return { 
        type, 
        props: props || {}, 
        children 
    };
}

//this is added so it doesnt lose focus when you type in an input field after each letter input
//this happens because after each letter press it calls the usestate hook which calls render function that rerenders the entire page and so it loses focus

// Function to save focus state before re-render
function saveFocusState(container) {
    const activeElement = document.activeElement;
    if (activeElement && container.contains(activeElement)) {
        // Create a selector path to find the element after re-render
        const path = [];
        let current = activeElement;
        
        while (current && current !== container) {
            const parent = current.parentElement;
            if (parent) {
                const index = Array.from(parent.children).indexOf(current);
                path.unshift({
                    tagName: current.tagName.toLowerCase(),
                    index: index
                });
            }
            current = parent;
        }
        
        return {
            path: path,
            selectionStart: activeElement.selectionStart,
            selectionEnd: activeElement.selectionEnd,
            value: activeElement.value,
            id: activeElement.id || null // Store ID if available
        };
    }
    return null;
}

// Function to restore focus state after re-render
function restoreFocusState(container, focusState) {
    if (!focusState) return;
    
    try {
        // If we have an ID, try to find by ID first (most reliable)
        if (focusState.id) {
            const elementById = container.querySelector(`#${focusState.id}`);
            if (elementById) {
                elementById.focus();
                if (elementById.setSelectionRange && 
                    typeof focusState.selectionStart === 'number') {
                    elementById.setSelectionRange(focusState.selectionStart, focusState.selectionEnd);
                }
                return;
            }
        }
        
        let element = container;
        
        // Navigate to the element using the saved path
        for (const step of focusState.path) {
            const children = Array.from(element.children);
            
            // Primary approach: use index to find the exact element
            if (step.index >= 0 && step.index < children.length) {
                const childByIndex = children[step.index];
                // Verify the tag matches to ensure we have the right element
                if (childByIndex && childByIndex.tagName.toLowerCase() === step.tagName) {
                    element = childByIndex;
                } else {
                    // Fallback: find by tag name if index doesn't match
                    const childByTag = children.find(child => 
                        child.tagName.toLowerCase() === step.tagName
                    );
                    element = childByTag;
                }
            } else {
                // Fallback: find by tag name if index is invalid
                const childByTag = children.find(child => 
                    child.tagName.toLowerCase() === step.tagName
                );
                element = childByTag;
            }
            
            if (!element) return; // Path not found
        }
        
        // Restore focus and selection
        if (element && element.focus) {
            element.focus();
            
            // Restore cursor position for input elements
            if (element.setSelectionRange && 
                typeof focusState.selectionStart === 'number') {
                element.setSelectionRange(focusState.selectionStart, focusState.selectionEnd);
            }
        }
    } catch (error) {
        // Silently fail if focus restoration doesn't work
        console.warn('Focus restoration failed:', error);
    }
}

// Function to clean up event listeners from an element
function cleanupEventListeners(element) {
    //check if that element has multiple event listeners
    if (activeEventListeners.has(element)) {
        const listeners = activeEventListeners.get(element);
        listeners.forEach(({ eventName, handler }) => {
            element.removeEventListener(eventName, handler);
        });
        activeEventListeners.delete(element);
    }
    
    // Clean up child elements recursively
    Array.from(element.children).forEach(child => cleanupEventListeners(child));
}

// naive renderer for rendering virtual DOM nodes to the DOM
export function render(vnode, container) {
    // text node
    if (typeof vnode === 'string' || typeof vnode === 'number') {
      const text = document.createTextNode(vnode);
      container.appendChild(text);
      return text;
    }
  
    // element node
    const el = document.createElement(vnode.type);
  
    // props / attributes
    for (const key in vnode.props || {}) {
      const value = vnode.props[key];
      
      // Check if this is an event handler
      if (key.startsWith('on') && typeof value === 'function') {
        // Handle event listeners
        const eventName = key.toLowerCase().slice(2);
        el.addEventListener(eventName, value);
        
        // Track the listener for cleanup
        if (!activeEventListeners.has(el)) {
            activeEventListeners.set(el, []);
        }
        activeEventListeners.get(el).push({ eventName, handler: value });
      } else {
        // Handle regular attributes
        el.setAttribute(key, value);
      }
    }
  
    // children
    vnode.children.flat().forEach(child => render(child, el));
  
    container.appendChild(el);
    return el;
}

// Simple state management and re-render approach
let currentRenderFunction = null; // Store the render function instead of static vnode
let currentContainer = null;
let stateStore = []; // Store all state instances for cleanup
let currentStateIndex = 0; // Track current state index during render
let activeEventListeners = new WeakMap(); // Track event listeners for cleanup

export function mount(renderFunction, container) {
    currentRenderFunction = renderFunction;
    currentContainer = container;
    
    // Clean up existing event listeners before clearing DOM
    cleanupEventListeners(container);
    
    // Clear container and render fresh (no focus preservation needed for initial mount)
    container.innerHTML = '';
    
    // Reset state index for fresh render
    currentStateIndex = 0;
    //if renderFunction is a function, call it to get the vnode
    //if renderFunction is a vnode, use it directly
    const vnode = typeof renderFunction === 'function' ? renderFunction() : renderFunction;
    render(vnode, container);
}

export function rerender() {
    //if currentRenderFunction and currentContainer are defined, rerender
    if (currentRenderFunction && currentContainer) {
        // Save focus state before clearing DOM
        const focusState = saveFocusState(currentContainer);
        
        // Clean up existing event listeners before clearing DOM
        cleanupEventListeners(currentContainer);
        
        // Clear and re-render everything with fresh vnode
        currentContainer.innerHTML = '';
        
        // Reset state index for consistent state access
        currentStateIndex = 0;
        //if currentRenderFunction is a function, call it to get the vnode
        //if currentRenderFunction is a vnode, use it directly
        const vnode = typeof currentRenderFunction === 'function' ? currentRenderFunction() : currentRenderFunction;
        render(vnode, currentContainer);
        
        // Restore focus state after re-render
        // Use setTimeout to ensure DOM is fully updated
        setTimeout(() => {
            restoreFocusState(currentContainer, focusState);
        }, 0);
    }
}

// Simple state hook
export function useState(initialValue) {
    const stateIndex = currentStateIndex++;
    
    // Initialize state if it doesn't exist
    if (stateStore[stateIndex] === undefined) {
        stateStore[stateIndex] = initialValue;
    }
    
    const setValue = function(newValue) {
        stateStore[stateIndex] = newValue;
        rerender(); // Trigger full re-render on state change
    };
    
    const getValue = function() {
        return stateStore[stateIndex];
    };
    
    return [getValue, setValue];
}

// Persistent state hook using localStorage
export function useLocalState(key, initialValue) {
    if (typeof key !== 'string' || key.trim() === '') {
        throw new Error('useLocalState(): key must be a non-empty string');
    }
    
    const stateIndex = currentStateIndex++;
    
    // Initialize state if it doesn't exist
    if (stateStore[stateIndex] === undefined) {
        try {
            const storedValue = localStorage.getItem(key);
            stateStore[stateIndex] = storedValue !== null ? JSON.parse(storedValue) : initialValue;
        } catch (error) {
            console.warn(`useLocalState(): Failed to parse localStorage value for key "${key}":`, error);
            stateStore[stateIndex] = initialValue;
        }
    }
    
    const setValue = function(newValue) {
        stateStore[stateIndex] = newValue;
        try {
            localStorage.setItem(key, JSON.stringify(newValue));
        } catch (error) {
            console.warn(`useLocalState(): Failed to save to localStorage for key "${key}":`, error);
        }
        rerender(); // Trigger full re-render on state change
    };
    
    const getValue = function() {
        return stateStore[stateIndex];
    };
    
    return [getValue, setValue];
}

// Persistent state hook using sessionStorage
export function useSessionState(key, initialValue) {
    if (typeof key !== 'string' || key.trim() === '') {
        throw new Error('useSessionState(): key must be a non-empty string');
    }
    
    const stateIndex = currentStateIndex++;
    
    // Initialize state if it doesn't exist
    if (stateStore[stateIndex] === undefined) {
        try {
            const storedValue = sessionStorage.getItem(key);
            stateStore[stateIndex] = storedValue !== null ? JSON.parse(storedValue) : initialValue;
        } catch (error) {
            console.warn(`useSessionState(): Failed to parse sessionStorage value for key "${key}":`, error);
            stateStore[stateIndex] = initialValue;
        }
    }
    
    const setValue = function(newValue) {
        stateStore[stateIndex] = newValue;
        try {
            sessionStorage.setItem(key, JSON.stringify(newValue));
        } catch (error) {
            console.warn(`useSessionState(): Failed to save to sessionStorage for key "${key}":`, error);
        }
        rerender(); // Trigger full re-render on state change
    };
    
    const getValue = function() {
        return stateStore[stateIndex];
    };
    
    return [getValue, setValue];
}

// Simple routing system
let routes = {};
let currentRoute = '/';

export function addRoute(path, component) {
    // Input validation
    if (!path || typeof path !== 'string') {
        throw new Error('addRoute(): path must be a non-empty string');
    }
    
    if (!component || (typeof component !== 'function' && typeof component !== 'object')) {
        throw new Error('addRoute(): component must be a function or object');
    }
    
    routes[path] = component;
}

export function navigate(path) {
    // Input validation
    if (!path || typeof path !== 'string') {
        throw new Error('navigate(): path must be a non-empty string');
    }
    
    // Basic URL validation
    if (!path.startsWith('/')) {
        throw new Error('navigate(): path must start with "/"');
    }
    
    currentRoute = path;
    // Update browser URL without page reload
    window.history.pushState({}, '', path);
    rerender(); // Trigger re-render with new route
}

export function getCurrentRoute() {
    return currentRoute;
}

export function Router() {
    const RouteComponent = routes[currentRoute];
    if (RouteComponent) {
        return typeof RouteComponent === 'function' ? RouteComponent() : RouteComponent;
    }
    // Default 404 component
    return h('div', {}, h('h1', {}, '404 - Page Not Found'));
}

// Initialize router on page load
if (typeof window !== 'undefined') {
    // Set initial route from URL
    currentRoute = window.location.pathname;
    
    // Handle browser back/forward buttons
    window.addEventListener('popstate', () => {
        currentRoute = window.location.pathname;
        rerender();
    });
}
